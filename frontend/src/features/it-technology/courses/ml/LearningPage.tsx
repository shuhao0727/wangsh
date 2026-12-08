/**
 * 《机器学习》高中选修交互课主入口（/it-technology/ml）
 * 统一复用跨课程五步动态课堂底座，已上线 12 节核心标杆课：
 * 第 0 课《规则编程 vs 机器学习》、第 1 课《K 近邻（KNN）》、第 2 课《回归与梯度下降》、第 3 课《逻辑回归与模型评估》、第 4 课《朴素贝叶斯》、第 5 课《决策树与集成学习》、第 6 课《支持向量机（SVM）》、第 7 课《K-Means 与 DBSCAN》、第 8 课《PCA 主成分降维》、第 9 课《Q-Learning 强化学习》、第 10 课《协同过滤推荐系统》、第 11 课《典型算法竞技场》
 */

import React, { lazy } from "react";
import { Cpu } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import type { LessonCompletionEvidence, LessonStepKey } from "../../classroom/types";
import { ML_CLASSROOM_LESSONS, ML_MODULE_GROUPS } from "./classroom/catalog";

type LessonComponentProps = {
  initialStep?: LessonStepKey;
  onChangeStepUrl?: (step: LessonStepKey) => void;
  completed: boolean;
  onMarkComplete: (evidence?: LessonCompletionEvidence) => void;
};

type LazyLessonComponent = React.LazyExoticComponent<React.ComponentType<LessonComponentProps>>;

const ArenaLesson = lazy(() =>
  import("./classroom/arena/ArenaLesson").then((m) => ({ default: m.ArenaLesson })),
);
const ClusteringLesson = lazy(() =>
  import("./classroom/clustering/ClusteringLesson").then((m) => ({ default: m.ClusteringLesson })),
);
const DecisionTreeLesson = lazy(() =>
  import("./classroom/decisionTree/DecisionTreeLesson").then((m) => ({ default: m.DecisionTreeLesson })),
);
const KnnLesson = lazy(() =>
  import("./classroom/KnnLesson").then((m) => ({ default: m.KnnLesson })),
);
const LogisticLesson = lazy(() =>
  import("./classroom/logistic/LogisticLesson").then((m) => ({ default: m.LogisticLesson })),
);
const NaiveBayesLesson = lazy(() =>
  import("./classroom/naiveBayes/NaiveBayesLesson").then((m) => ({ default: m.NaiveBayesLesson })),
);
const PcaLesson = lazy(() =>
  import("./classroom/pca/PcaLesson").then((m) => ({ default: m.PcaLesson })),
);
const QLearningLesson = lazy(() =>
  import("./classroom/qLearning/QLearningLesson").then((m) => ({ default: m.QLearningLesson })),
);
const RecommenderLesson = lazy(() =>
  import("./classroom/recommender/RecommenderLesson").then((m) => ({ default: m.RecommenderLesson })),
);
const RegressionLesson = lazy(() =>
  import("./classroom/regression/RegressionLesson").then((m) => ({ default: m.RegressionLesson })),
);
const RuleVsMlLesson = lazy(() =>
  import("./classroom/ruleVsMl/RuleVsMlLesson").then((m) => ({ default: m.RuleVsMlLesson })),
);
const SvmLesson = lazy(() =>
  import("./classroom/svm/SvmLesson").then((m) => ({ default: m.SvmLesson })),
);

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

const ML_LESSON_COMPONENTS: Record<string, LazyLessonComponent> = {
  "rule-vs-ml": RuleVsMlLesson,
  "regression-gd": RegressionLesson,
  "logistic-eval": LogisticLesson,
  "naive-bayes": NaiveBayesLesson,
  "decision-tree-ensemble": DecisionTreeLesson,
  svm: SvmLesson,
  "kmeans-dbscan": ClusteringLesson,
  pca: PcaLesson,
  "q-learning": QLearningLesson,
  recommender: RecommenderLesson,
  knn: KnnLesson,
  arena: ArenaLesson,
};

interface MLLearningPageProps {
  embedded?: boolean;
}

const MLLearningPage: React.FC<MLLearningPageProps> = ({ embedded = false }) => (
  <CourseClassroomLayout
    courseKey="ml"
    courseTitle="机器学习"
    courseSubtitle="高中选修"
    courseIcon={<Cpu className="h-4 w-4" />}
    lessons={ML_CLASSROOM_LESSONS}
    moduleGroups={ML_MODULE_GROUPS}
    defaultLessonId="rule-vs-ml"
    embedded={embedded}
    renderLesson={({ lesson, initialStep, onChangeStepUrl, completed, onMarkComplete }) => {
      const LessonComponent = ML_LESSON_COMPONENTS[lesson.id] ?? RuleVsMlLesson;
      return (
        <LessonComponent
          initialStep={initialStep}
          onChangeStepUrl={onChangeStepUrl}
          completed={completed}
          onMarkComplete={onMarkComplete}
        />
      );
    }}
    renderLegacyArchive={({ embedded: isEmb, onBackToClassroom }) => (
      <LegacyLearningArchive embedded={isEmb} onBackToClassroom={onBackToClassroom} />
    )}
  />
);

export default MLLearningPage;
