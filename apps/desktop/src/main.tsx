import { createRoot } from "react-dom/client";
import "./base.css";
import { App } from "./App";
import { AccountGate } from "./Account";

createRoot(document.getElementById("root")!).render(
  <AccountGate>{profile => <App profile={profile}/>}</AccountGate>,
);
