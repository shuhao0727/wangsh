import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@components": path.resolve(__dirname, "src/components"),
      "@pages": path.resolve(__dirname, "src/pages"),
      "@layouts": path.resolve(__dirname, "src/layouts"),
      "@services": path.resolve(__dirname, "src/services"),
      "@utils": path.resolve(__dirname, "src/utils"),
      "@hooks": path.resolve(__dirname, "src/hooks"),
      "@assets": path.resolve(__dirname, "src/assets"),
      "@styles": path.resolve(__dirname, "src/styles"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    css: false,
    // GitHub Actions 2-vCPU 运行器并发执行 195 个 jsdom 测试文件时，
    // 交互课堂全流程集成测试偶尔超过默认 5000ms，留足稳定裕量。
    testTimeout: 20000,
    // PythonLab 是核心交互模块，纳入默认门禁防止流程图/调试/终端能力回归。
    // Query hooks 和 service 层覆盖键值稳定性与 API 形状。
    include: [
      "src/components/**/*.test.{ts,tsx}",
      "src/pages/AIAgents/**/*.test.{ts,tsx}",
      "src/pages/Games/Knn/**/*.test.{ts,tsx}",
      "src/pages/Xbk/**/*.test.{ts,tsx}",
      "src/features/python-lab/**/*.test.{ts,tsx}",
      "src/pages/Admin/ITTechnology/DianmingManager.test.tsx",
      "src/pages/Admin/ITTechnology/itExam/**/*.test.{ts,tsx}",
      "src/pages/ITTechnology/**/*.test.{ts,tsx}",
      "src/features/it-technology/lab/**/*.test.{ts,tsx}",
      "src/features/it-technology/courses/**/*.test.{ts,tsx}",
      "src/features/it-technology/classroom/**/*.test.{ts,tsx}",
      // 学情分析图表配色是 Canvas 渲染，var() 静默失效会导致整图全黑，
      // 因此把它纳入默认门禁（chartTheme 必须与 CSS token 保持同色）。
      "src/pages/Admin/AgentData/**/*.test.{ts,tsx}",
      "src/pages/Admin/Assessment/**/*.test.{ts,tsx}",
      "src/pages/Admin/ClassroomInteraction/**/*.test.{ts,tsx}",
      "src/pages/Admin/Informatics/**/*.test.{ts,tsx}",
      "src/pages/Informatics/**/*.test.{ts,tsx}",
      "src/hooks/queries/**/*.test.{ts,tsx}",
      "src/hooks/useEventSource.test.ts",
      "src/hooks/useAppMeta.metadata.test.tsx",
      "src/layouts/*.test.tsx",
      "src/pages/Home/**/*.test.{ts,tsx}",
      "src/features/personal-programs/**/*.test.{ts,tsx}",
      "src/pages/PersonalPrograms/**/*.test.{ts,tsx}",
      "src/pages/Admin/PersonalPrograms/**/*.test.{ts,tsx}",
      "src/pages/Admin/Dashboard/index.permissions.test.tsx",
      // 测试连接结果以后端 data.success 判定（FE-TEST-01），防止失败被显示成成功。
      "src/pages/Admin/AIAgents/**/*.test.{ts,tsx}",
      "src/pages/Admin/GroupDiscussion/**/*.test.{ts,tsx}",
      "src/lib/**/*.test.{ts,tsx}",
      "src/services/**/*.test.{ts,tsx}",
      "src/utils/**/*.test.{ts,tsx}",
    ],
  },
});
