// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AccordPayeeRegistry} from "./AccordPayeeRegistry.sol";

/// @title AccordEscrow
/// @notice Milestone escrow for hired freelance jobs on QDay Aevum, paid in tUSD8 (6 decimals).
///         The client pays the full job price in at hire; each milestone is paid to the freelancer
///         the moment the client approves it (or automatically once the review window passes).
///         A rejected milestone is frozen until the parties agree a split, an Accord arbitrator rules,
///         or the arbitration window lapses (50/50). The owner can only add or remove arbitrators.
///         Either side can end a contract (client with notice, freelancer by quitting); unfinished
///         milestones are refunded, submitted or disputed work is protected. Both sides rate each
///         other, and every wallet builds an on-chain track record.
contract AccordEscrow is ReentrancyGuard, Ownable2Step {
    using SafeERC20 for IERC20;

    // ───────────────────────────── Types ─────────────────────────────

    enum ContractStatus { None, Offered, Active, Completed, Declined, Withdrawn, Ended }

    enum MilestoneStatus {
        InProgress,
        Submitted,
        ChangesRequested,
        Paid,
        Disputed,
        InArbitration,
        Resolved,
        Refunded
    }

    /// @notice Per-contract time windows, in seconds.
    struct Windows {
        uint32 review; // client's review time after a submission
        uint32 negotiation; // before a dispute may go to arbitration
        uint32 arbitration; // arbitrator's time to rule
        uint32 endNotice; // notice before unsubmitted milestones are refunded
    }

    /// @notice One escrow contract for one hired job. Called "Contract" in the UI.
    struct Job {
        address client;
        address freelancer;
        bytes32 jobId; // keccak256 of the off-chain job id
        bytes32 termsHash; // keccak256 of the canonical job terms JSON
        uint256 totalAmount;
        uint256 paidOut;
        uint256 refunded;
        uint64 hiredAt;
        uint64 acceptedAt;
        Windows windows;
        ContractStatus status;
        uint8 milestoneCount;
    }

    struct Milestone {
        uint256 amount;
        uint64 dueDate;
        uint64 submittedAt;
        bytes32 submissionHash;
        uint8 revisions;
        MilestoneStatus status;
    }

    /// @notice Who ended a contract early.
    enum Party { None, Client, Freelancer }

    /// @notice Early-ending state for one contract (kept apart from Job to keep the Job struct small).
    struct Ending {
        uint64 requestedAt; // client's end request (0 = none); the notice runs from here
        Party endedBy;
        bool finalized; // unfinished milestones have been refunded
    }

    /// @notice A wallet's public track record, built only from what happened in this contract.
    struct Record {
        uint32 jobsCompletedAsFreelancer;
        uint32 jobsCompletedAsClient;
        uint256 earned;
        uint256 spent;
        uint32 ratingSum;
        uint32 ratingCount;
        uint32 disputes;
        uint32 contractsEnded;
    }

    /// @notice How a disputed milestone was closed.
    enum Resolution { Settled, Ruled, TimedOut }

    /// @notice Dispute state for one milestone (kept apart from Milestone to keep the Milestone struct small).
    struct Dispute {
        uint64 openedAt; // starts the negotiation clock
        uint64 arbitrationAt; // 0 = arbitration not started
        address offerBy; // 0 = no open split offer
        uint256 offerToFreelancer; // freelancer's share in the open offer; the client gets the rest
        uint32 offerNonce; // increases with every new offer
        bytes32 reasonHash; // keccak256 of the rejection / escalation note
    }

    // ─────────────────────────── Constants ───────────────────────────

    uint8 public constant MAX_MILESTONES = 10;
    uint32 public constant MIN_WINDOW = 60; // 1 minute (live demos)
    uint32 public constant MAX_WINDOW = 30 days;
    uint8 public constant ESCALATE_AFTER_REVISIONS = 2;

    // ──────────────────────────── Storage ────────────────────────────

    IERC20 public immutable token;
    AccordPayeeRegistry public immutable registry;

    uint256 private _jobCount;
    mapping(uint256 => Job) private _jobs;
    mapping(uint256 => Milestone[]) private _milestones;
    mapping(uint256 => mapping(uint8 => Dispute)) private _disputes;
    mapping(address => bool) public isArbitrator;
    mapping(uint256 => Ending) private _endings;
    mapping(uint256 => mapping(address => bool)) public hasRated;
    mapping(address => Record) private _records;

    // ──────────────────────────── Events ─────────────────────────────

    event ContractHired(
        uint256 indexed id,
        address indexed client,
        address indexed freelancer,
        bytes32 jobId,
        uint256 totalAmount,
        uint8 milestoneCount,
        bytes32 termsHash
    );
    event ContractAccepted(uint256 indexed id);
    event OfferDeclined(uint256 indexed id, uint256 refunded);
    event OfferWithdrawn(uint256 indexed id, uint256 refunded);
    event WorkSubmitted(uint256 indexed id, uint8 indexed milestone, bytes32 submissionHash, uint64 reviewDeadline);
    event ChangesRequested(uint256 indexed id, uint8 indexed milestone, bytes32 commentHash, uint8 revision);
    event MilestonePaid(uint256 indexed id, uint8 indexed milestone, uint256 amount, bool autoApproved);
    event ContractCompleted(uint256 indexed id, bytes32 receiptHash);
    event MilestoneRejected(uint256 indexed id, uint8 indexed milestone, bytes32 reasonHash, uint64 negotiationDeadline);
    event DisputeEscalated(uint256 indexed id, uint8 indexed milestone, bytes32 reasonHash, uint64 negotiationDeadline);
    event SplitProposed(
        uint256 indexed id, uint8 indexed milestone, address indexed by, uint256 toFreelancer, uint32 nonce
    );
    event ArbitrationStarted(uint256 indexed id, uint8 indexed milestone, address indexed by, uint64 arbitrationDeadline);
    event DisputeResolved(
        uint256 indexed id,
        uint8 indexed milestone,
        uint256 toFreelancer,
        uint256 toClient,
        Resolution how,
        address arbitrator,
        bytes32 rulingHash
    );
    event ArbitratorSet(address indexed arbitrator, bool allowed);
    event EndRequested(uint256 indexed id, bytes32 reasonHash, uint64 endsAt);
    event FreelancerQuit(uint256 indexed id, bytes32 reasonHash);
    event MilestoneRefunded(uint256 indexed id, uint8 indexed milestone, uint256 amount);
    event Rated(uint256 indexed id, address indexed by, address indexed subject, uint8 stars, bytes32 commentHash);

    // ──────────────────────────── Errors ─────────────────────────────

    error NotFound();
    error NotClient();
    error NotFreelancer();
    error WrongContractStatus(ContractStatus current);
    error WrongMilestoneStatus(MilestoneStatus current);
    error BadMilestone();
    error InvalidParties();
    error InvalidMilestones();
    error InvalidWindows();
    error InvalidHash();
    error NameNotVerified();
    error TooEarly(uint64 availableAt);
    error NotParty();
    error NotArbitrator();
    error NotEnoughRevisions();
    error InvalidAmount();
    error NoOpenOffer();
    error StaleOffer();
    error OwnOffer();
    error AlreadyEnding();
    error NotEnding();
    error AlreadyRated();
    error InvalidRating();

    constructor(IERC20 token_, AccordPayeeRegistry registry_) Ownable(msg.sender) {
        token = token_;
        registry = registry_;
    }

    // ─────────────────────────── Hiring ──────────────────────────────

    /// @notice Hire a freelancer: pulls the full job price (sum of milestone amounts) into escrow.
    /// @dev Caller must have approved this contract for the total on the tUSD8 token.
    function hire(
        address freelancer,
        bytes32 freelancerNameHash,
        bytes32 jobId,
        bytes32 termsHash,
        uint256[] calldata amounts,
        uint64[] calldata dueDates,
        Windows calldata windows
    ) external nonReentrant returns (uint256 id) {
        if (freelancer == address(0) || freelancer == msg.sender) revert InvalidParties();
        if (jobId == bytes32(0) || termsHash == bytes32(0)) revert InvalidHash();
        _validateWindows(windows);
        uint256 total = _validateMilestones(amounts, dueDates);
        if (!registry.verifyPayee(freelancer, freelancerNameHash)) revert NameNotVerified();

        id = _storeJob(freelancer, jobId, termsHash, total, windows, uint8(amounts.length));
        _storeMilestones(id, amounts, dueDates);
        _emitHired(id);
        token.safeTransferFrom(msg.sender, address(this), total);
    }

    /// @notice Freelancer accepts the hire offer; work can start.
    function acceptContract(uint256 id) external {
        Job storage job = _job(id);
        _onlyFreelancer(job);
        _requireStatus(job, ContractStatus.Offered);

        job.status = ContractStatus.Active;
        job.acceptedAt = uint64(block.timestamp);
        emit ContractAccepted(id);
    }

    /// @notice Freelancer declines the offer; the client is refunded in full.
    function declineOffer(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        _onlyFreelancer(job);
        _requireStatus(job, ContractStatus.Offered);

        job.status = ContractStatus.Declined;
        uint256 amount = _refundAll(job);
        emit OfferDeclined(id, amount);
        token.safeTransfer(job.client, amount);
    }

    /// @notice Client withdraws the offer before the freelancer accepts; full refund.
    function withdrawOffer(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        _onlyClient(job);
        _requireStatus(job, ContractStatus.Offered);

        job.status = ContractStatus.Withdrawn;
        uint256 amount = _refundAll(job);
        emit OfferWithdrawn(id, amount);
        token.safeTransfer(job.client, amount);
    }

    // ────────────────────────── Milestones ───────────────────────────

    /// @notice Freelancer submits work for milestone `i` (first time or after changes were requested).
    function submitWork(uint256 id, uint8 i, bytes32 submissionHash) external {
        Job storage job = _job(id);
        _onlyFreelancer(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.InProgress && m.status != MilestoneStatus.ChangesRequested) {
            revert WrongMilestoneStatus(m.status);
        }
        if (submissionHash == bytes32(0)) revert InvalidHash();

        m.status = MilestoneStatus.Submitted;
        m.submittedAt = uint64(block.timestamp);
        m.submissionHash = submissionHash;
        emit WorkSubmitted(id, i, submissionHash, m.submittedAt + job.windows.review);
    }

    /// @notice Client approves milestone `i`; its amount is paid to the freelancer in this transaction.
    /// @dev Also allowed while ChangesRequested, Disputed or InArbitration: the client may always
    ///      change their mind in the freelancer's favour (pays the full milestone).
    function approve(uint256 id, uint8 i) external nonReentrant {
        Job storage job = _job(id);
        _onlyClient(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        MilestoneStatus s = m.status;
        if (
            s != MilestoneStatus.Submitted && s != MilestoneStatus.ChangesRequested && s != MilestoneStatus.Disputed
                && s != MilestoneStatus.InArbitration
        ) revert WrongMilestoneStatus(s);
        _pay(id, job, i, m, false);
    }

    /// @notice Client asks for changes on a submitted milestone; the freelancer can resubmit.
    function requestChanges(uint256 id, uint8 i, bytes32 commentHash) external {
        Job storage job = _job(id);
        _onlyClient(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.Submitted) revert WrongMilestoneStatus(m.status);
        if (commentHash == bytes32(0)) revert InvalidHash();
        // after an ending is finalized nothing can be resubmitted, so the client must approve or reject
        if (_endings[id].finalized) revert AlreadyEnding();

        m.status = MilestoneStatus.ChangesRequested;
        m.revisions += 1;
        emit ChangesRequested(id, i, commentHash, m.revisions);
    }

    /// @notice Anyone may pay out a submission the client left unreviewed past the review window.
    function claimAutoApproval(uint256 id, uint8 i) external nonReentrant {
        Job storage job = _job(id);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.Submitted) revert WrongMilestoneStatus(m.status);
        uint64 deadline = m.submittedAt + job.windows.review;
        if (block.timestamp <= deadline) revert TooEarly(deadline + 1);

        _pay(id, job, i, m, true);
    }

    // ─────────────────────────── Disputes ────────────────────────────

    /// @notice Client rejects a submission. The milestone's money stays locked until the dispute ends.
    function reject(uint256 id, uint8 i, bytes32 reasonHash) external {
        Job storage job = _job(id);
        _onlyClient(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.Submitted) revert WrongMilestoneStatus(m.status);
        uint64 deadline = _openDispute(job, id, i, m, reasonHash);
        emit MilestoneRejected(id, i, reasonHash, deadline);
    }

    /// @notice Freelancer turns repeated change requests into a dispute (stops endless revisions).
    function escalate(uint256 id, uint8 i, bytes32 reasonHash) external {
        Job storage job = _job(id);
        _onlyFreelancer(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.ChangesRequested) revert WrongMilestoneStatus(m.status);
        if (m.revisions < ESCALATE_AFTER_REVISIONS) revert NotEnoughRevisions();
        uint64 deadline = _openDispute(job, id, i, m, reasonHash);
        emit DisputeEscalated(id, i, reasonHash, deadline);
    }

    /// @notice Either party offers a split of a disputed milestone; replaces any open offer.
    function proposeSplit(uint256 id, uint8 i, uint256 toFreelancer) external {
        Job storage job = _job(id);
        _onlyParty(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        _requireDisputeOpen(m);
        if (toFreelancer > m.amount) revert InvalidAmount();

        Dispute storage d = _disputes[id][i];
        d.offerBy = msg.sender;
        d.offerToFreelancer = toFreelancer;
        d.offerNonce += 1;
        emit SplitProposed(id, i, msg.sender, toFreelancer, d.offerNonce);
    }

    /// @notice The other party accepts the open offer. `nonce` must match, so a swapped offer can't be accepted blindly.
    function acceptSplit(uint256 id, uint8 i, uint32 nonce) external nonReentrant {
        Job storage job = _job(id);
        _onlyParty(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        _requireDisputeOpen(m);

        Dispute storage d = _disputes[id][i];
        if (d.offerBy == address(0)) revert NoOpenOffer();
        if (d.offerNonce != nonce) revert StaleOffer();
        if (d.offerBy == msg.sender) revert OwnOffer();
        _resolve(id, job, i, m, d.offerToFreelancer, Resolution.Settled, bytes32(0));
    }

    /// @notice Either party sends the dispute to an Accord arbitrator once the negotiation window has passed.
    function startArbitration(uint256 id, uint8 i) external {
        Job storage job = _job(id);
        _onlyParty(job);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.Disputed) revert WrongMilestoneStatus(m.status);
        Dispute storage d = _disputes[id][i];
        uint64 opensAt = d.openedAt + job.windows.negotiation;
        if (block.timestamp <= opensAt) revert TooEarly(opensAt + 1);

        m.status = MilestoneStatus.InArbitration;
        d.arbitrationAt = uint64(block.timestamp);
        emit ArbitrationStarted(id, i, msg.sender, d.arbitrationAt + job.windows.arbitration);
    }

    /// @notice An arbitrator (who is not a party to this contract) splits the disputed milestone.
    function rule(uint256 id, uint8 i, uint256 toFreelancer, bytes32 rulingHash) external nonReentrant {
        Job storage job = _job(id);
        if (!isArbitrator[msg.sender] || msg.sender == job.client || msg.sender == job.freelancer) {
            revert NotArbitrator();
        }
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.InArbitration) revert WrongMilestoneStatus(m.status);
        if (toFreelancer > m.amount) revert InvalidAmount();
        if (rulingHash == bytes32(0)) revert InvalidHash();
        _resolve(id, job, i, m, toFreelancer, Resolution.Ruled, rulingHash);
    }

    /// @notice If no ruling arrives within the arbitration window, anyone may split the milestone 50/50.
    function claimArbitrationTimeout(uint256 id, uint8 i) external nonReentrant {
        Job storage job = _job(id);
        _requireStatus(job, ContractStatus.Active);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.InArbitration) revert WrongMilestoneStatus(m.status);
        uint64 deadline = _disputes[id][i].arbitrationAt + job.windows.arbitration;
        if (block.timestamp <= deadline) revert TooEarly(deadline + 1);
        // odd last unit goes to the freelancer
        _resolve(id, job, i, m, m.amount - m.amount / 2, Resolution.TimedOut, bytes32(0));
    }

    /// @notice Owner adds or removes an Accord arbitrator. This is the owner's only power.
    function setArbitrator(address arbitrator, bool allowed) external onlyOwner {
        if (arbitrator == address(0)) revert InvalidParties();
        isArbitrator[arbitrator] = allowed;
        emit ArbitratorSet(arbitrator, allowed);
    }

    // ─────────────────────── Endings & ratings ───────────────────────

    /// @notice Client ends the contract. After the end notice, unfinished milestones are refunded.
    ///         The freelancer may still submit during the notice; submitted work is protected.
    function endContract(uint256 id, bytes32 reasonHash) external {
        Job storage job = _job(id);
        _onlyClient(job);
        _requireStatus(job, ContractStatus.Active);
        if (reasonHash == bytes32(0)) revert InvalidHash();
        Ending storage e = _endings[id];
        if (e.endedBy != Party.None) revert AlreadyEnding();

        e.endedBy = Party.Client;
        e.requestedAt = uint64(block.timestamp);
        emit EndRequested(id, reasonHash, e.requestedAt + job.windows.endNotice);
    }

    /// @notice Anyone may apply a client's end request once the notice has passed.
    function finalizeEnd(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        _requireStatus(job, ContractStatus.Active);
        Ending storage e = _endings[id];
        if (e.endedBy != Party.Client || e.finalized) revert NotEnding();
        uint64 endsAt = e.requestedAt + job.windows.endNotice;
        if (block.timestamp <= endsAt) revert TooEarly(endsAt + 1);
        _refundUnfinished(id, job, e);
    }

    /// @notice Freelancer gives up the unfinished work; it is refunded to the client right away.
    function quit(uint256 id, bytes32 reasonHash) external nonReentrant {
        Job storage job = _job(id);
        _onlyFreelancer(job);
        _requireStatus(job, ContractStatus.Active);
        if (reasonHash == bytes32(0)) revert InvalidHash();
        Ending storage e = _endings[id];
        if (e.finalized) revert AlreadyEnding();

        e.endedBy = Party.Freelancer;
        emit FreelancerQuit(id, reasonHash);
        _refundUnfinished(id, job, e);
    }

    /// @notice Each side rates the other once, after the contract has finished.
    function rate(uint256 id, uint8 stars, bytes32 commentHash) external {
        Job storage job = _job(id);
        _onlyParty(job);
        if (job.status != ContractStatus.Completed && job.status != ContractStatus.Ended) {
            revert WrongContractStatus(job.status);
        }
        if (stars < 1 || stars > 5) revert InvalidRating();
        if (hasRated[id][msg.sender]) revert AlreadyRated();

        hasRated[id][msg.sender] = true;
        address subject = msg.sender == job.client ? job.freelancer : job.client;
        Record storage r = _records[subject];
        r.ratingSum += stars;
        r.ratingCount += 1;
        emit Rated(id, msg.sender, subject, stars, commentHash);
    }

    // ───────────────────────────── Views ─────────────────────────────

    function getJob(uint256 id) external view returns (Job memory) {
        return _job(id);
    }

    function getMilestone(uint256 id, uint8 i) external view returns (Milestone memory) {
        _job(id);
        return _milestone(id, i);
    }

    function getMilestones(uint256 id) external view returns (Milestone[] memory) {
        _job(id);
        return _milestones[id];
    }

    /// @notice Amount of this contract's money still held in escrow.
    function heldAmount(uint256 id) external view returns (uint256) {
        Job storage job = _job(id);
        return job.totalAmount - job.paidOut - job.refunded;
    }

    function jobCount() external view returns (uint256) {
        return _jobCount;
    }

    /// @notice When the current submission auto-approves; 0 if the milestone is not awaiting review.
    function reviewDeadline(uint256 id, uint8 i) external view returns (uint64) {
        Job storage job = _job(id);
        Milestone storage m = _milestone(id, i);
        if (m.status != MilestoneStatus.Submitted) return 0;
        return m.submittedAt + job.windows.review;
    }

    function getEnding(uint256 id) external view returns (Ending memory) {
        _job(id);
        return _endings[id];
    }

    function getRecord(address who) external view returns (Record memory) {
        return _records[who];
    }

    function getDispute(uint256 id, uint8 i) external view returns (Dispute memory) {
        _job(id);
        _milestone(id, i);
        return _disputes[id][i];
    }

    /// @notice When arbitration may be requested; 0 if the milestone is not Disputed.
    function negotiationDeadline(uint256 id, uint8 i) external view returns (uint64) {
        Job storage job = _job(id);
        if (_milestone(id, i).status != MilestoneStatus.Disputed) return 0;
        return _disputes[id][i].openedAt + job.windows.negotiation;
    }

    /// @notice When the 50/50 timeout may be claimed; 0 if the milestone is not InArbitration.
    function arbitrationDeadline(uint256 id, uint8 i) external view returns (uint64) {
        Job storage job = _job(id);
        if (_milestone(id, i).status != MilestoneStatus.InArbitration) return 0;
        return _disputes[id][i].arbitrationAt + job.windows.arbitration;
    }

    // ─────────────────────────── Internals ───────────────────────────

    function _storeJob(
        address freelancer,
        bytes32 jobId,
        bytes32 termsHash,
        uint256 total,
        Windows calldata windows,
        uint8 milestoneCount
    ) private returns (uint256 id) {
        id = ++_jobCount;
        Job storage job = _jobs[id];
        job.client = msg.sender;
        job.freelancer = freelancer;
        job.jobId = jobId;
        job.termsHash = termsHash;
        job.totalAmount = total;
        job.hiredAt = uint64(block.timestamp);
        job.windows = windows;
        job.status = ContractStatus.Offered;
        job.milestoneCount = milestoneCount;
    }

    function _storeMilestones(uint256 id, uint256[] calldata amounts, uint64[] calldata dueDates) private {
        Milestone[] storage ms = _milestones[id];
        for (uint256 k = 0; k < amounts.length; k++) {
            ms.push(
                Milestone({
                    amount: amounts[k],
                    dueDate: dueDates[k],
                    submittedAt: 0,
                    submissionHash: bytes32(0),
                    revisions: 0,
                    status: MilestoneStatus.InProgress
                })
            );
        }
    }

    function _emitHired(uint256 id) private {
        Job storage job = _jobs[id];
        emit ContractHired(
            id, job.client, job.freelancer, job.jobId, job.totalAmount, job.milestoneCount, job.termsHash
        );
    }

    function _pay(uint256 id, Job storage job, uint8 i, Milestone storage m, bool autoApproved) private {
        uint256 amount = m.amount;
        m.status = MilestoneStatus.Paid;
        job.paidOut += amount;
        _recordPayout(job, amount);
        emit MilestonePaid(id, i, amount, autoApproved);
        _closeIfDone(id, job);

        token.safeTransfer(job.freelancer, amount);
    }

    function _openDispute(Job storage job, uint256 id, uint8 i, Milestone storage m, bytes32 reasonHash)
        private
        returns (uint64 negotiationEnds)
    {
        if (reasonHash == bytes32(0)) revert InvalidHash();
        m.status = MilestoneStatus.Disputed;
        _records[job.client].disputes += 1;
        _records[job.freelancer].disputes += 1;
        Dispute storage d = _disputes[id][i];
        d.openedAt = uint64(block.timestamp);
        d.reasonHash = reasonHash;
        negotiationEnds = d.openedAt + job.windows.negotiation;
    }

    /// @dev Closes a disputed milestone: freelancer gets `toFreelancer`, the client the rest. CEI: state, then transfers.
    function _resolve(
        uint256 id,
        Job storage job,
        uint8 i,
        Milestone storage m,
        uint256 toFreelancer,
        Resolution how,
        bytes32 rulingHash
    ) private {
        uint256 toClient = m.amount - toFreelancer;
        m.status = MilestoneStatus.Resolved;
        job.paidOut += toFreelancer;
        job.refunded += toClient;
        _recordPayout(job, toFreelancer);
        emit DisputeResolved(
            id, i, toFreelancer, toClient, how, how == Resolution.Ruled ? msg.sender : address(0), rulingHash
        );
        _closeIfDone(id, job);

        if (toFreelancer > 0) token.safeTransfer(job.freelancer, toFreelancer);
        if (toClient > 0) token.safeTransfer(job.client, toClient);
    }

    /// @dev Refunds every InProgress / ChangesRequested milestone. CEI: state and events, then one transfer.
    function _refundUnfinished(uint256 id, Job storage job, Ending storage e) private {
        e.finalized = true;
        Milestone[] storage ms = _milestones[id];
        uint256 total;
        for (uint256 k = 0; k < ms.length; k++) {
            Milestone storage m = ms[k];
            if (m.status == MilestoneStatus.InProgress || m.status == MilestoneStatus.ChangesRequested) {
                m.status = MilestoneStatus.Refunded;
                total += m.amount;
                emit MilestoneRefunded(id, uint8(k), m.amount);
            }
        }
        job.refunded += total;
        _closeIfDone(id, job);
        if (total > 0) token.safeTransfer(job.client, total);
    }

    function _recordPayout(Job storage job, uint256 amount) private {
        if (amount == 0) return;
        _records[job.freelancer].earned += amount;
        _records[job.client].spent += amount;
    }

    /// @dev When every milestone is closed: Ended if an ending refunded work, otherwise Completed.
    function _closeIfDone(uint256 id, Job storage job) private {
        if (!_allMilestonesClosed(id)) return;
        bool ended = _endings[id].finalized;
        job.status = ended ? ContractStatus.Ended : ContractStatus.Completed;
        if (job.paidOut > 0) {
            _records[job.freelancer].jobsCompletedAsFreelancer += 1;
            _records[job.client].jobsCompletedAsClient += 1;
        }
        if (ended) {
            _records[job.freelancer].contractsEnded += 1;
            _records[job.client].contractsEnded += 1;
        }
        emit ContractCompleted(id, _receiptHash(id, job));
    }

    function _refundAll(Job storage job) private returns (uint256 amount) {
        amount = job.totalAmount - job.paidOut - job.refunded;
        job.refunded += amount;
    }

    function _allMilestonesClosed(uint256 id) private view returns (bool) {
        Milestone[] storage ms = _milestones[id];
        for (uint256 k = 0; k < ms.length; k++) {
            MilestoneStatus s = ms[k].status;
            if (s != MilestoneStatus.Paid && s != MilestoneStatus.Resolved && s != MilestoneStatus.Refunded) {
                return false;
            }
        }
        return true;
    }

    function _receiptHash(uint256 id, Job storage job) private view returns (bytes32) {
        return keccak256(
            abi.encode(
                block.chainid,
                address(this),
                id,
                job.client,
                job.freelancer,
                job.termsHash,
                job.totalAmount,
                job.paidOut,
                job.refunded,
                block.timestamp
            )
        );
    }

    function _validateMilestones(uint256[] calldata amounts, uint64[] calldata dueDates)
        private
        view
        returns (uint256 total)
    {
        uint256 n = amounts.length;
        if (n == 0 || n > MAX_MILESTONES || dueDates.length != n) revert InvalidMilestones();
        for (uint256 k = 0; k < n; k++) {
            if (amounts[k] == 0 || dueDates[k] <= block.timestamp) revert InvalidMilestones();
            total += amounts[k];
        }
    }

    function _validateWindows(Windows calldata w) private pure {
        if (
            !_inBounds(w.review) || !_inBounds(w.negotiation) || !_inBounds(w.arbitration)
                || !_inBounds(w.endNotice)
        ) revert InvalidWindows();
    }

    function _inBounds(uint32 seconds_) private pure returns (bool) {
        return seconds_ >= MIN_WINDOW && seconds_ <= MAX_WINDOW;
    }

    function _job(uint256 id) private view returns (Job storage job) {
        job = _jobs[id];
        if (job.status == ContractStatus.None) revert NotFound();
    }

    function _milestone(uint256 id, uint8 i) private view returns (Milestone storage) {
        Milestone[] storage ms = _milestones[id];
        if (i >= ms.length) revert BadMilestone();
        return ms[i];
    }

    function _onlyClient(Job storage job) private view {
        if (msg.sender != job.client) revert NotClient();
    }

    function _onlyFreelancer(Job storage job) private view {
        if (msg.sender != job.freelancer) revert NotFreelancer();
    }

    function _onlyParty(Job storage job) private view {
        if (msg.sender != job.client && msg.sender != job.freelancer) revert NotParty();
    }

    function _requireDisputeOpen(Milestone storage m) private view {
        if (m.status != MilestoneStatus.Disputed && m.status != MilestoneStatus.InArbitration) {
            revert WrongMilestoneStatus(m.status);
        }
    }

    function _requireStatus(Job storage job, ContractStatus expected) private view {
        if (job.status != expected) revert WrongContractStatus(job.status);
    }
}
