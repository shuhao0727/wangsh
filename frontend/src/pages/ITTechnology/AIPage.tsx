import React from "react";
import AILearningPage from "@/features/it-technology/courses/ai/LearningPage";

const AIPage: React.FC = () => {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <AILearningPage embedded />
    </div>
  );
};

export default AIPage;
