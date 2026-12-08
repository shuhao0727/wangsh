import type React from "react";
import { useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PythonLabWorkspace } from "@/features/python-lab/PythonLabWorkspace";

const PythonLabPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const handleSelectId = useCallback(
    (nextId: string) => {
      if (!nextId) return;
      if (id !== nextId) {
        void navigate(`/it-technology/python-lab/${nextId}`, { replace: true });
      }
    },
    [id, navigate],
  );

  return (
    <div className="ws-embedded-controls flex h-screen min-h-0 flex-col overflow-hidden">
      <PythonLabWorkspace initialId={id} onSelectId={handleSelectId} backHref="/it-technology" />
    </div>
  );
};

export default PythonLabPage;
