import React from "react";
import MLPage from "./MLPage";

const MLFullPage: React.FC = () => (
  <div className="ws-embedded-controls flex h-dvh flex-col overflow-hidden bg-[var(--ws-color-bg)]">
    <MLPage />
  </div>
);

export default MLFullPage;
