import { createRoot } from "react-dom/client";
import "./base.css";
import { Hero } from "./Hero";

createRoot(document.getElementById("root")!).render(
  <main className="page"><Hero name="Asheesh" active={3} reviews={2} /></main>
);
