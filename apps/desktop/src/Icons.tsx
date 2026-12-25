import { useId } from "react";
import { useSession } from "./store";
import type { Agent } from "./data";
import mark from "./mark.svg";

export function ProjectIcon({ id, size = 18 }: { id: string; size?: number }) {
  const project = useSession(s => s.projects.find(p => p.id === id));
  if (id === "orvia") return <img width={size} height={size} src={mark} alt="" />;
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden
    fill={`var(--${project?.color ?? "dim"})`}>
    {id === "prism" ? <>
      <path d="M11 2 1 20h7L15 9z" /><path d="m16 10 7 10H10z" opacity=".78" />
    </> : id === "relay" ? <>
      <path d="M2 15 9 4h6L8 15zM9 20 16 9h6l-7 11z" />
    </> : <><path d="m12 1 11 5.8L12 13 1 6.8z"/><path d="m1 12 3-1.6 8 4.5 8-4.5 3 1.6-11 6z" opacity=".82"/>
      <path d="m1 17 3-1.6 8 4.5 8-4.5 3 1.6-11 6z" opacity=".6"/></>}
  </svg>;
}

export function ProjectLabel({ id }: { id: string }) {
  const project = useSession(s => s.projects.find(p => p.id === id));
  return <span className="project-label"><ProjectIcon id={id} /><span className="truncate">{project?.name}</span></span>;
}

export function AgentIcon({ name, size = 17 }: { name: Agent; size?: number }) {
  const gradient = useId();
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    {name === "Claude" ? Array.from({ length: 12 }, (_, i) =>
      <path key={i} fill="#ed8c60" d="M11 12 10.5 1 13 0l.4 12.7-2.6 1Z" transform={`rotate(${i * 30} 12 12)`}/>)
      : name === "Gemini" ? <>
        <defs><linearGradient id={gradient} x2=".7" y2="1"><stop stopColor="#ff8375"/>
          <stop offset=".5" stopColor="#9186ff"/><stop offset="1" stopColor="#4cb1ff"/></linearGradient></defs>
        <path fill={`url(#${gradient})`} d="M12 0Q13 10.8 24 12 13.4 13 12 24 10.7 13 0 12 10.8 10.6 12 0"/>
      </> : Array.from({ length: 6 }, (_, i) =>
        <path key={i} fill="none" stroke="currentColor" strokeWidth="1.55" d="M9 13.7V5.1a5.35 5.35 0 0 1 9.95.5M9 8.5l3-1.7"
          transform={`rotate(${i * 60} 12 12)`}/>)}
  </svg>;
}

// Pixel portraits keep the sample profiles local and distinct at small sizes.
export function Avatar({ name, size = 26 }: { name: string; size?: number }) {
  const index = ["Maya Chen", "Liam Park", "Riya Patel"].indexOf(name) + 1;
  return <svg role="img" aria-label={name} viewBox="0 0 16 16" width={size} height={size}
    className="rounded-full" shapeRendering="crispEdges">
    <title>{name}</title>
    <path fill={["#f3af7b", "#c4adfa", "#83cabe", "#9ebcfc"][index]} d="M0 0h16v16H0z"/>
    <path fill={index === 2 ? "#77432e" : "#342335"} d="M3 12V5h1V3h2V2h5v1h1v1h1v8Z"/>
    <path fill={["#c88255", "#ffce98", "#f7c391", "#bc7153"][index]} d="M5 5h6v1h1v2h1v2h-1v1h-1v1H9v2H7v-2H5v-2H4V8h1z"/>
    <path fill="#352536" d="M6 8h1v1H6zm4 0h1v1h-1z"/>
    <path fill="#282335" d="M3 16v-2h2v-1h2v1h2v-1h2v1h2v2z"/>
    {index === 0 && <path fill="#402b29" d="M5 10h1v1h5v-1h1v2h-1v1H6v-1H5zM4 5h6v1H7v1H4z"/>}
    {index === 1 && <path fill="#342335" d="M3 5h7v1h2v1H7V6H6v1H5v6H2V9h1z"/>}
    {index === 3 && <path fill="#342335" d="M2 6h3v8H2zm3-1h7v1H8v1H5zm7 1h2v7h-2z"/>}
  </svg>;
}
