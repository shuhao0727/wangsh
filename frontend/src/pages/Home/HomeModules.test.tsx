import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { HomeModules } from "./HomeModules";

describe("HomeModules 学习入口导航", () => {
  afterEach(() => {
    cleanup();
  });

  it("五个模块均渲染为原生路由链接且默认本页打开", () => {
    render(
      <MemoryRouter initialEntries={["/home"]}>
        <HomeModules />
      </MemoryRouter>,
    );

    const expected: Array<[RegExp, string]> = [
      [/AI 智能体/, "/ai-agents"],
      [/信息科技/, "/it-technology"],
      [/信息学竞赛/, "/informatics"],
      [/个人程序/, "/personal-programs"],
      [/文章/, "/articles"],
    ];

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(5);

    for (const [name, href] of expected) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).not.toHaveAttribute("target", "_blank");
    }
  });
});
