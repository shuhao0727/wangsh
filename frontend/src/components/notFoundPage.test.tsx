import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import NotFoundPage from "@/pages/NotFound";

const renderAt = (initialEntries: string[]) =>
  render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/home" element={<div>HOME_PAGE</div>} />
        <Route path="/prev" element={<div>PREV_PAGE</div>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("NotFoundPage", () => {
  const originalHistoryLength = Object.getOwnPropertyDescriptor(window.history, "length");

  afterEach(() => {
    if (originalHistoryLength) {
      Object.defineProperty(window.history, "length", originalHistoryLength);
    }
    vi.restoreAllMocks();
  });

  it("renders 404 code, heading, description, and requested pathname", () => {
    renderAt(["/missing/course/404-check"]);

    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "页面不存在" })).toBeInTheDocument();
    expect(screen.getByText("/missing/course/404-check")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回首页" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回上一页" })).toBeInTheDocument();
  });

  it("navigates to /home when clicking 返回首页", () => {
    renderAt(["/does-not-exist"]);

    fireEvent.click(screen.getByRole("button", { name: "返回首页" }));
    expect(screen.getByText("HOME_PAGE")).toBeInTheDocument();
  });

  it("navigates back when history has previous entries", () => {
    Object.defineProperty(window.history, "length", { value: 2, configurable: true });
    renderAt(["/prev", "/does-not-exist"]);

    fireEvent.click(screen.getByRole("button", { name: "返回上一页" }));
    expect(screen.getByText("PREV_PAGE")).toBeInTheDocument();
  });

  it("falls back to /home when history has no previous entry", () => {
    Object.defineProperty(window.history, "length", { value: 1, configurable: true });
    renderAt(["/does-not-exist"]);

    fireEvent.click(screen.getByRole("button", { name: "返回上一页" }));
    expect(screen.getByText("HOME_PAGE")).toBeInTheDocument();
  });
});
