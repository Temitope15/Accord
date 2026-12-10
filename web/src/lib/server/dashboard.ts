// Server-only: Home's to-dos and quick stats. To-dos come from a list of sources; each module adds its own.
import { contractTodos } from "@/lib/server/contracts";
import { sql } from "@/lib/server/db";
import type { DashboardStat, Todo, User } from "@/lib/types";

type TodoSource = (user: User) => Promise<Todo[]>;

const profileTodos: TodoSource = async (user) =>
  user.role === "freelancer" && user.portfolio.length === 0
    ? [{ kind: "add_portfolio", title: "Add a portfolio piece so clients can see your work", link: "/dashboard/profile", dueAt: null }]
    : [];

const firstJobTodo: TodoSource = async (user) => {
  if (user.role !== "client") return [];
  const rows = await sql`SELECT 1 FROM jobs WHERE client = ${user.address} LIMIT 1`;
  return rows.length ? [] : [{ kind: "post_first_job", title: "Post your first job", link: "/dashboard/jobs/new", dueAt: null }];
};

/** Client: one to-do per open job with proposals still waiting for a decision. */
const proposalsWaiting: TodoSource = async (user) => {
  if (user.role !== "client") return [];
  const rows = await sql`
    SELECT j.id, j.title, count(*)::int AS n
    FROM jobs j JOIN proposals p ON p.job_id = j.id
    WHERE j.client = ${user.address} AND j.status = 'open' AND p.status = 'submitted'
    GROUP BY j.id
    ORDER BY max(p.created_at) DESC
    LIMIT 10`;
  return rows.map((r) => ({
    kind: "proposals_waiting",
    title: `${r.n} ${r.n === 1 ? "proposal" : "proposals"} waiting on ${r.title}`,
    link: `/dashboard/jobs/${r.id}`,
    dueAt: null,
  }));
};

// Add a source here for each new kind of to-do (proposals to review, milestones to approve, disputes…).
const SOURCES: TodoSource[] = [contractTodos, proposalsWaiting, profileTodos, firstJobTodo];

export async function getTodos(user: User): Promise<Todo[]> {
  return (await Promise.all(SOURCES.map((s) => s(user)))).flat();
}

export async function getStats(user: User): Promise<DashboardStat[]> {
  const a = user.address;
  if (user.role === "client") {
    const [r] = await sql`
      SELECT
        (SELECT count(*)::int FROM jobs WHERE client = ${a} AND status = 'open') AS open_jobs,
        (SELECT count(*)::int FROM contracts WHERE client = ${a}) AS contracts,
        (SELECT count(*)::int FROM proposals p JOIN jobs j ON j.id = p.job_id
           WHERE j.client = ${a} AND j.status = 'open' AND p.status = 'submitted') AS waiting`;
    return [
      { key: "open_jobs", label: "Open jobs", value: r.open_jobs as number },
      { key: "contracts", label: "Contracts", value: r.contracts as number },
      { key: "proposals_waiting", label: "Proposals waiting", value: r.waiting as number },
    ];
  }
  const [r] = await sql`
    SELECT
      (SELECT count(*)::int FROM proposals WHERE freelancer = ${a} AND status <> 'withdrawn') AS sent,
      (SELECT count(*)::int FROM contracts WHERE freelancer = ${a}) AS contracts,
      (SELECT count(*)::int FROM proposals WHERE freelancer = ${a} AND status = 'hired') AS hired`;
  return [
    { key: "proposals_sent", label: "Proposals sent", value: r.sent as number },
    { key: "contracts", label: "Contracts", value: r.contracts as number },
    { key: "times_hired", label: "Times hired", value: r.hired as number },
  ];
}
