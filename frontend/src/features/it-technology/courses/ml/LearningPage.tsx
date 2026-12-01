/**
 * 《机器学习》高中选修交互课主入口（/it-technology/ml）
 * 统一复用跨课程五步动态课堂底座，已上线 12 节核心标杆课：
 * 第 0 课《规则编程 vs 机器学习》、第 1 课《K 近邻（KNN）》、第 2 课《回归与梯度下降》、第 3 课《逻辑回归与模型评估》、第 4 课《朴素贝叶斯》、第 5 课《决策树与集成学习》、第 6 课《支持向量机（SVM）》、第 7 课《K-Means 与 DBSCAN》、第 8 课《PCA 主成分降维》、第 9 课《Q-Learning 强化学习》、第 10 课《协同过滤推荐系统》、第 11 课《典型算法竞技场》
 */

import React, { lazy } from "react";
import { Cpu } from "lucide-react";
import { CourseClassroomLayout } from "../../classroom/CourseClassroomLayout";
import { ArenaLesson } from "./classroom/arena/ArenaLesson";
import { ML_CLASSROOM_LESSONS, ML_MODULE_GROUPS } from "./classroom/catalog";
import { ClusteringLesson } from "./classroom/clustering/ClusteringLesson";
import { DecisionTreeLesson } from "./classroom/decisionTree/DecisionTreeLesson";
import { KnnLesson } from "./classroom/KnnLesson";
import { LogisticLesson } from "./classroom/logistic/LogisticLesson";
import { NaiveBayesLesson } from "./classroom/naiveBayes/NaiveBayesLesson";
import { PcaLesson } from "./classroom/pca/PcaLesson";
import { QLearningLesson } from "./classroom/qLearning/QLearningLesson";
import { RecommenderLesson } from "./classroom/recommender/RecommenderLesson";
import { RegressionLesson } from "./classroom/regression/RegressionLesson";
import { RuleVsMlLesson } from "./classroom/ruleVsMl/RuleVsMlLesson";
import { SvmLesson } from "./classroom/svm/SvmLesson";

const LegacyLearningArchive = lazy(() => import("./LegacyLearningArchive"));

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
      if (lesson.id === "rule-vs-ml") {
        return (
          <RuleVsMlLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "regression-gd") {
        return (
          <RegressionLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "logistic-eval") {
        return (
          <LogisticLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "naive-bayes") {
        return (
          <NaiveBayesLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "decision-tree-ensemble") {
        return (
          <DecisionTreeLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "svm") {
        return (
          <SvmLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "kmeans-dbscan") {
        return (
          <ClusteringLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "pca") {
        return (
          <PcaLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "q-learning") {
        return (
          <QLearningLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "recommender") {
        return (
          <RecommenderLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "knn") {
        return (
          <KnnLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      if (lesson.id === "arena") {
        return (
          <ArenaLesson
            initialStep={initialStep}
            onChangeStepUrl={onChangeStepUrl}
            completed={completed}
            onMarkComplete={onMarkComplete}
          />
        );
      }
      return (
        <RuleVsMlLesson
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
