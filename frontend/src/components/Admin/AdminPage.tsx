import React from "react";

type Props = {
  children: React.ReactNode;
  maxWidth?: number;
  padding?: number | string;
  scrollable?: boolean;
};

const AdminPage: React.FC<Props> = ({
  children,
  maxWidth,
  padding = "1.125rem clamp(1.25rem, 2.5vw, 2.125rem) 1.25rem",
  scrollable = true,
}) => {
  return (
    <div
      className="ws-admin-page ws-embedded-controls"
      style={{
        width: "100%",
        flex: 1,
        maxWidth: maxWidth ? maxWidth : "100%",
        margin: "0 auto",
        padding,
        minHeight: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: scrollable ? "auto" : "hidden",
      }}
    >
      {children}
    </div>
  );
};

export default AdminPage;
