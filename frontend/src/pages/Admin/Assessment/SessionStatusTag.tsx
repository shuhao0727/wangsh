import React from "react";
import { Badge } from "@/components/ui/badge";
import { statusMap } from "./statisticsHelpers";

export const StatusTag: React.FC<{ status: string }> = ({ status }) => {
  const item = statusMap[status] || {
    label: status,
    variant: "neutral" as const,
    dotClass: "bg-text-tertiary",
  };
  return (
    <Badge variant={item.variant} className="gap-1.5 font-medium">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.dotClass}`}
        aria-hidden="true"
      />
      {item.label}
    </Badge>
  );
};
