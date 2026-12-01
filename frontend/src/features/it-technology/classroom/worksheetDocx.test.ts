import { describe, expect, it } from "vitest";
import { AGENTS_CLASSROOM_LESSONS } from "../courses/agents/classroom/catalog";
import {
  AGENTS_WORKSHEETS,
  type AgentsLessonId,
} from "../courses/agents/classroom/agentsWorksheets";
import { AI_CLASSROOM_LESSONS } from "../courses/ai/classroom/catalog";
import { AI_WORKSHEETS, type AiLessonId } from "../courses/ai/classroom/aiWorksheets";
import { ML_CLASSROOM_LESSONS } from "../courses/ml/classroom/catalog";
import { ML_WORKSHEETS, type MlLessonId } from "../courses/ml/classroom/mlWorksheets";
import {
  buildLessonWorksheetDocxBytes,
  buildLessonWorksheetFilename,
} from "./worksheetDocx";
import type { LessonWorksheetLiveData } from "./worksheetTypes";

const DECODER = new TextDecoder("utf-8");

function readZipStoreEntries(bytes: Uint8Array): Map<string, string> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate EOCD signature 0x06054b50 from end
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= 0; i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThanOrEqual(0);
  const entryCount = dv.getUint16(eocdOffset + 10, true);
  let cdOffset = dv.getUint32(eocdOffset + 16, true);
  const entries = new Map<string, string>();

  for (let i = 0; i < entryCount; i += 1) {
    expect(dv.getUint32(cdOffset, true)).toBe(0x02014b50);
    const flags = dv.getUint16(cdOffset + 8, true);
    expect(flags & 0x0800).toBe(0x0800);
    const method = dv.getUint16(cdOffset + 10, true);
    expect(method).toBe(0);
    const compSize = dv.getUint32(cdOffset + 20, true);
    const uncompSize = dv.getUint32(cdOffset + 24, true);
    expect(compSize).toBe(uncompSize);
    const nameLen = dv.getUint16(cdOffset + 28, true);
    const extraLen = dv.getUint16(cdOffset + 30, true);
    const commentLen = dv.getUint16(cdOffset + 32, true);
    const localOffset = dv.getUint32(cdOffset + 42, true);
    const name = DECODER.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    // Verify local header matches central directory
    expect(dv.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLen = dv.getUint16(localOffset + 26, true);
    const localExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const fileSlice = bytes.subarray(dataStart, dataStart + uncompSize);
    entries.set(name, DECODER.decode(fileSlice));

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

const SAMPLE_LIVE_DATA: LessonWorksheetLiveData = {
  draft: {
    groupName: "第 3 探索组 <A&B>",
    members: "张伟、李敏 \"组长\"\u0007",
    section1: "发现结论 1 & 对比规则局限",
    section2: "实验证据：K=5 时准确率提升到 93.8%\n第二行发现",
    section3: "数据清洗与归一化不可缺少",
  },
  cards: [
    { label: "热身赛", value: "4 : 5", sub: "人机盲测", highlight: true },
    { label: "实验准确率", value: "93.8%", sub: "Min-Max 归一化" },
  ],
  passedPythonLevels: [1, 3],
  quizCorrect: 4,
  quizTotal: 5,
  quizAnswered: 5,
  extraRecords: [{ label: "班级数据源", value: "高一(3)班样本（32 人）" }],
};

describe("ML student worksheet templates and pure-TS .docx generator", () => {
  it("covers all 12 ML lessons consistently with catalog metadata", () => {
    expect(ML_CLASSROOM_LESSONS).toHaveLength(12);
    for (const lesson of ML_CLASSROOM_LESSONS) {
      const tpl = ML_WORKSHEETS[lesson.id as MlLessonId];
      expect(tpl).toBeDefined();
      expect(tpl.lessonId).toBe(lesson.id);
      expect(tpl.lessonNumber).toBe(lesson.number);
      expect(tpl.lessonTitle).toBe(lesson.title);
      expect(tpl.step4Experiment.pythonLevels.map((l) => l.level)).toEqual([1, 2, 3]);
      expect(tpl.step5Report.sectionLabels).toHaveLength(3);
    }
  });

  it("builds valid ZIP/OOXML .docx packages for all 12 lessons in blank and filled modes", () => {
    for (const lesson of ML_CLASSROOM_LESSONS) {
      const tpl = ML_WORKSHEETS[lesson.id as MlLessonId];

      const blankBytes = buildLessonWorksheetDocxBytes(tpl, "blank", SAMPLE_LIVE_DATA);
      expect(blankBytes[0]).toBe(0x50);
      expect(blankBytes[1]).toBe(0x4b);
      expect(blankBytes[2]).toBe(0x03);
      expect(blankBytes[3]).toBe(0x04);
      const blankEntries = readZipStoreEntries(blankBytes);
      expect(Array.from(blankEntries.keys())).toEqual([
        "[Content_Types].xml",
        "_rels/.rels",
        "docProps/core.xml",
        "docProps/app.xml",
        "word/_rels/document.xml.rels",
        "word/styles.xml",
        "word/header1.xml",
        "word/footer1.xml",
        "word/document.xml",
      ]);

      const blankDoc = blankEntries.get("word/document.xml")!;
      expect(blankDoc).toContain("空白任务单");
      expect(blankDoc).toContain(tpl.step4Experiment.pythonLevels[0].title);
      expect(blankDoc).toContain("☐ 已完成");
      expect(blankDoc).not.toContain("第 3 探索组");
      expect(blankDoc).not.toContain("☑ 已通过挑战");

      const filledBytes = buildLessonWorksheetDocxBytes(tpl, "filled", SAMPLE_LIVE_DATA);
      const filledEntries = readZipStoreEntries(filledBytes);
      const filledDoc = filledEntries.get("word/document.xml")!;
      expect(filledDoc).toContain("本堂实验记录版");
      expect(filledDoc).toContain("第 3 探索组 &lt;A&amp;B&gt;");
      expect(filledDoc).toContain("张伟、李敏 &quot;组长&quot;");
      expect(filledDoc).not.toContain("\u0007");
      expect(filledDoc).toContain("93.8%");
      expect(filledDoc).toContain("☑ 已通过挑战");
      expect(filledDoc).toContain("答对 4 / 5 题（已作答 5 题）");
      expect(filledDoc).toContain("高一(3)班样本（32 人）");

      const docParsed = new DOMParser().parseFromString(filledDoc, "application/xml");
      expect(docParsed.querySelector("parsererror")).toBeNull();
    }
  });

  it("covers all 10 Course 2 AI lessons and builds valid ZIP/OOXML .docx files", () => {
    const aiReadyIds: AiLessonId[] = [
      "ml-to-dl",
      "mlp-xor",
      "backprop-act",
      "cnn-vision",
      "diffusion",
      "token-embedding",
      "self-attention",
      "sampling-temp",
      "llm-cot",
      "ai-safety",
    ];
    for (const id of aiReadyIds) {
      const lessonMeta = AI_CLASSROOM_LESSONS.find((l) => l.id === id);
      const tpl = AI_WORKSHEETS[id];
      expect(lessonMeta).toBeDefined();
      expect(tpl.lessonId).toBe(id);
      expect(tpl.lessonNumber).toBe(lessonMeta!.number);
      expect(tpl.lessonTitle).toBe(lessonMeta!.title);
      expect(tpl.step4Experiment.pythonLevels.map((l) => l.level)).toEqual([1, 2, 3]);

      const blankEntries = readZipStoreEntries(buildLessonWorksheetDocxBytes(tpl, "blank", SAMPLE_LIVE_DATA));
      const blankDoc = blankEntries.get("word/document.xml")!;
      expect(blankDoc).toContain("空白任务单");
      expect(blankDoc).toContain(tpl.step4Experiment.pythonLevels[0].title);
      expect(blankDoc).not.toContain("第 3 探索组");

      const filledEntries = readZipStoreEntries(buildLessonWorksheetDocxBytes(tpl, "filled", SAMPLE_LIVE_DATA));
      const filledDoc = filledEntries.get("word/document.xml")!;
      expect(filledDoc).toContain("本堂实验记录版");
      expect(filledDoc).toContain("第 3 探索组 &lt;A&amp;B&gt;");
      expect(filledDoc).toContain("☑ 已通过挑战");
      const docParsed = new DOMParser().parseFromString(filledDoc, "application/xml");
      expect(docParsed.querySelector("parsererror")).toBeNull();
    }
  });

  it("covers all 10 Course 3 Agents lessons (0..9) and builds valid ZIP/OOXML .docx files", () => {
    const agentsReadyIds: AgentsLessonId[] = [
      "bare-vs-agent",
      "persona-json",
      "tool-use",
      "rag-handbook",
      "memory-slots",
      "react-planning",
      "reflection",
      "multi-agent",
      "prompt-injection",
      "agent-capstone",
    ];
    for (const id of agentsReadyIds) {
      const lessonMeta = AGENTS_CLASSROOM_LESSONS.find((l) => l.id === id);
      const tpl = AGENTS_WORKSHEETS[id];
      expect(lessonMeta).toBeDefined();
      expect(tpl.lessonId).toBe(id);
      expect(tpl.lessonNumber).toBe(lessonMeta!.number);
      expect(tpl.lessonTitle).toBe(lessonMeta!.title);
      expect(tpl.step4Experiment.pythonLevels.map((l) => l.level)).toEqual([1, 2, 3]);

      const blankEntries = readZipStoreEntries(buildLessonWorksheetDocxBytes(tpl, "blank", SAMPLE_LIVE_DATA));
      const blankDoc = blankEntries.get("word/document.xml")!;
      expect(blankDoc).toContain("空白任务单");
      expect(blankDoc).toContain(tpl.step4Experiment.pythonLevels[0].title);
      expect(blankDoc).not.toContain("第 3 探索组");

      const filledEntries = readZipStoreEntries(buildLessonWorksheetDocxBytes(tpl, "filled", SAMPLE_LIVE_DATA));
      const filledDoc = filledEntries.get("word/document.xml")!;
      expect(filledDoc).toContain("本堂实验记录版");
      expect(filledDoc).toContain("第 3 探索组 &lt;A&amp;B&gt;");
      expect(filledDoc).toContain("☑ 已通过挑战");
      const docParsed = new DOMParser().parseFromString(filledDoc, "application/xml");
      expect(docParsed.querySelector("parsererror")).toBeNull();
    }
  });

  it("formats clean .docx filenames for blank and filled downloads", () => {
    expect(buildLessonWorksheetFilename(ML_WORKSHEETS.knn, "blank")).toBe(
      "第01课-K近邻KNN-学生任务单-空白版.docx",
    );
    expect(buildLessonWorksheetFilename(ML_WORKSHEETS["rule-vs-ml"], "filled")).toBe(
      "第00课-亲手驯出你的第一个AI-学生任务单-本堂记录版.docx",
    );
    expect(buildLessonWorksheetFilename(AI_WORKSHEETS["cnn-vision"], "blank")).toBe(
      "第03课-卷积神经网络CNN-学生任务单-空白版.docx",
    );
  });
});
