import React from "react";
import AgentsPage from "./AgentsPage";

const AgentsFullPage: React.FC = () => (
  <div className="ws-embedded-controls flex h-dvh flex-col overflow-hidden bg-[var(--ws-color-bg)]">
    <AgentsPage />
  </div>
);

export default AgentsFullPage;
