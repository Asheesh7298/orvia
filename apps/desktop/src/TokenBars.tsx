import { agents, type Agent } from "./data";
import { AgentIcon } from "./Icons";

export function TokenBars({ total, values }: {
  total: number;
  values: { agent: Agent; tokens: number | null; partial?: boolean }[];
}) {
  return values.map(({ agent, tokens, partial }) => <div key={agent} className="bars">
    <span className="flex items-center gap-2"><AgentIcon name={agent}/>{agent}</span>
    <div><span className={["orange", "purple", "blue"][agents.indexOf(agent)]}
      style={{ width: total && tokens ? tokens / total * 100 + "%" : 0 }}/></div>
    <span>{tokens === null ? "—" : tokens.toLocaleString() + (partial ? "*" : "")}</span>
  </div>);
}
