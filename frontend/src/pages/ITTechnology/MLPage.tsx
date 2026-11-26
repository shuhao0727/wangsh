import React from "react";
import MLLearningPage from "@/features/it-technology/courses/ml/LearningPage";

const MLPage: React.FC = () => {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <MLLearningPage embedded />
    </div>
  );
};

export default MLPage;
