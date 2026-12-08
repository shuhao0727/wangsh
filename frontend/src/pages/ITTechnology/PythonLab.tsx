import React, { useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PythonLabWorkspace } from "@/features/python-lab/PythonLabWorkspace";

const PythonLabPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const handleSelectId = useCallback(
    (nextId: string) => {
      if (!nextId) return;
      if (id !== nextId) {
        navigate(`/it-technology/python-lab/${nextId}`, { replace: true });
      }
    },
    [id, navigate],
  );

  return <PythonLabWorkspace initialId={id} onSelectId={handleSelectId} />;
};

export default PythonLabPage;
