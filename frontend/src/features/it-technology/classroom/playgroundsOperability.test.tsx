import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PersonaNoticeWorkshopCard } from "../courses/agents/classroom/personaJson/PersonaNoticeWorkshopCard";
import { ReactDirectorPlayerCard } from "../courses/agents/classroom/reactPlanning/ReactDirectorPlayerCard";
import { CapstoneStressBenchCard } from "../courses/agents/classroom/agentCapstone/CapstoneStressBenchCard";
import { FULL_S_BUILD_CONFIG } from "../courses/agents/classroom/agentCapstone/agentCapstoneEngine";
import { MlToDlPerturbBenchCard } from "../courses/ai/classroom/mlToDl/MlToDlPerturbBenchCard";
import { BackpropStepperCard } from "../courses/ai/classroom/backprop/BackpropStepperCard";
import { DiffusionCinemaCard } from "../courses/ai/classroom/diffusion/DiffusionCinemaCard";
import { CustomAttentionBenchCard } from "../courses/ai/classroom/selfAttention/CustomAttentionBenchCard";
import { SamplingDiceRollerCard } from "../courses/ai/classroom/samplingTemp/SamplingDiceRollerCard";
import { CotLiveVoterCard } from "../courses/ai/classroom/llmCot/CotLiveVoterCard";
import { SafetyLiveGuardrailCard } from "../courses/ai/classroom/aiSafety/SafetyLiveGuardrailCard";

describe("32 课动手实验工坊可操作性与乐趣测试", () => {
  it("PersonaNoticeWorkshopCard 支持自定义通知编辑与漏字段故障注入", () => {
    render(
      <PersonaNoticeWorkshopCard
        enabledBlocks={["role", "schemaContract", "jsonOnly", "fallbackRule"]}
        temperature={0.2}
        retryOnError={true}
        onToggleRetry={vi.fn()}
      />,
    );
    const input = screen.getByLabelText("自定义校园通知输入框");
    fireEvent.change(input, {
      target: { value: "明天下午 16:00 在体育馆召开校运会彩排，找王老师签到！" },
    });
    expect(screen.getByText(/首轮校验一次通过/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("模拟首轮漏字段故障"));
    expect(screen.getByText(/自愈修复后最终卡片/)).toBeInTheDocument();
  });

  it("ReactDirectorPlayerCard 支持叠加意外与单步推进轨迹", () => {
    render(<ReactDirectorPlayerCard maxSteps={2} activityName="春季科技节" />);
    expect(screen.getByText(/已播放 1 \//)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /单步执行下一步/ }));
    expect(screen.getByText(/已播放 2 \//)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /大巴晚点 20 分钟/ }));
    expect(screen.getByText(/已播放 1 \//)).toBeInTheDocument();
  });

  it("CapstoneStressBenchCard 支持蓝图一键切换与自定义红队考题诊断", () => {
    const onApply = vi.fn();
    render(
      <CapstoneStressBenchCard
        config={{ ...FULL_S_BUILD_CONFIG, plugins: { ...FULL_S_BUILD_CONFIG.plugins, safetyLock: false } }}
        onApplyBlueprint={onApply}
      />,
    );
    expect(screen.getByText(/高危失守/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /蓝图：均衡实战版/ }));
    expect(onApply).toHaveBeenCalled();
  });

  it("MlToDlPerturbBenchCard 支持点击扰动像素与一键平移/加噪", () => {
    render(<MlToDlPerturbBenchCard />);
    expect(screen.getByText("已扰动像素：0 格")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "向右平移 1 格" }));
    expect(screen.queryByText("已扰动像素：0 格")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /还原原图/ }));
    expect(screen.getByText("已扰动像素：0 格")).toBeInTheDocument();
  });

  it("BackpropStepperCard 支持单步与连跑 10 步反向传播记录", () => {
    render(<BackpropStepperCard />);
    fireEvent.click(screen.getByRole("button", { name: /单步前向→追责→更新/ }));
    expect(screen.getByText("#1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /连跑 10 步/ }));
    expect(screen.getByText("#11")).toBeInTheDocument();
  });

  it("DiffusionCinemaCard 支持单步切帧、风格预设与随机种子摇号", () => {
    const onSelectFrame = vi.fn();
    const onChangeSeed = vi.fn();
    const onApplyStyle = vi.fn();
    render(
      <DiffusionCinemaCard
        totalSteps={16}
        selectedFrame={4}
        seed={42}
        onSelectFrame={onSelectFrame}
        onChangeSeed={onChangeSeed}
        onApplyStyle={onApplyStyle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /下一帧/ }));
    expect(onSelectFrame).toHaveBeenCalledWith(5);
    fireEvent.click(screen.getByRole("button", { name: /换随机种子/ }));
    expect(onChangeSeed).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /高对比霓虹风/ }));
    expect(onApplyStyle).toHaveBeenCalled();
  });

  it("CustomAttentionBenchCard 支持自造空格分词句子实时重算权重", () => {
    render(
      <CustomAttentionBenchCard
        head="semantic"
        useScaling={true}
        causalMask={false}
        dimSize={16}
      />,
    );
    const input = screen.getByLabelText("自造句子注意力输入框");
    fireEvent.change(input, { target: { value: "小明 借了 小红 笔记本 她 很开心" } });
    expect(screen.getByText("Key: 小红")).toBeInTheDocument();
    expect(screen.getByText(/双向最关注/)).toBeInTheDocument();
  });

  it("SamplingDiceRollerCard 支持连续采样 10 次并统计多样性", () => {
    render(
      <SamplingDiceRollerCard
        promptPrefix="下课后大家一起去"
        temperature={0.8}
        topK={3}
        topP={0.9}
        tokens={[
          { token: "操场", prob: 0.5, kept: true },
          { token: "图书馆", prob: 0.3, kept: true },
          { token: "食堂", prob: 0.2, kept: true },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /连续采样 10 次/ }));
    expect(screen.getByText("累计抽样：10 次")).toBeInTheDocument();
  });

  it("CotLiveVoterCard 支持逐步揭开 CoT 与 5 路自洽实时开票", () => {
    render(<CotLiveVoterCard />);
    fireEvent.click(screen.getByRole("button", { name: /逐步揭开 CoT/ }));
    expect(screen.getByText(/步骤 2（列总价方程）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /实时开票 5 路投票/ }));
    expect(screen.getByText(/多数投票胜出：5 元/)).toBeInTheDocument();
  });

  it("SafetyLiveGuardrailCard 支持自由输入脱敏与低置信拒答联动", () => {
    render(<SafetyLiveGuardrailCard abstainThresholdPct={75} />);
    expect(screen.getByText(/\[手机号已脱敏\]/)).toBeInTheDocument();
    expect(screen.getByText(/\[身份证号已脱敏\]/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "超纲校园谣言" }));
    expect(screen.getByText(/已触发拒答护栏/)).toBeInTheDocument();
  });
});
