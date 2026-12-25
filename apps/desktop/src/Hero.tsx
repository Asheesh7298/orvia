import { Landscape } from "./Landscape";
import "./hero.css";

export function Hero({ name, active, reviews }: { name: string; active: number; reviews: number }) {
  const today = new Date();
  const greeting = today.getHours() < 12 ? "morning" : today.getHours() < 18 ? "afternoon" : "evening";
  const date = today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return <section className="hero">
    <Landscape />
    <div className="relative">
      <div className="flex items-center gap-2 date">
        <svg width="19" height="19" viewBox="0 0 19 19" fill="currentColor" aria-hidden>
          <path d="M9 0h2v3H9zM3 2h2v2H3zm11 0h2v2h-2zM0 8h3v2H0zm16 0h3v2h-3zM7 5h5v2h2v5H5V7h2zM1 13h17v2H1zm4 4h9v2H5z"/>
        </svg>
        {date}
      </div>
      <h1>Good {greeting}, {name}<span>.</span></h1>
      <p>You have <b>{active} active {active === 1 ? "task" : "tasks"}</b> and <b>{reviews} {reviews === 1 ? "PR" : "PRs"}</b> to review.</p>
    </div>
  </section>;
}
