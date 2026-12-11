// Checks every file under events/ and prints one line per problem: file, field, what to fix.
import { formatProblem, loadEvents } from "../packages/schema/src/node.ts";

const { events, problems } = await loadEvents(process.cwd());

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(formatProblem(problem));
    if (process.env.GITHUB_ACTIONS === "true") {
      console.error(`::error file=${problem.file}::${problem.field}: ${problem.message}`);
    }
  }
  console.error(`\n${String(problems.length)} problem(s) in events/`);
  process.exit(1);
}

console.log(`events/: ${String(events.length)} event(s), no problems`);
