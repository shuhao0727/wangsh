import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryKeys } from "@/hooks/queries/queryKeys";
import GamesManagerPage from "@/pages/Admin/ITTechnology/GamesManager";
import { GameDetailModal } from "@/pages/ITTechnology/components/GameDetailModal";
import GamesRepoPage from "@/pages/ITTechnology/GamesRepo";
import api from "@/services/api";
import { gamesApi, type GameResource } from "@/services/it/games";
import {
  useAdminITGamesQuery,
  useITGameCategoriesQuery,
  useITGameLogsQuery,
  useITGameMutations,
  useITGamesQuery,
} from "@/hooks/queries/useITGamesQuery";

vi.mock("@/hooks/queries/useITGamesQuery", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/hooks/queries/useITGamesQuery")
  >();
  return {
    ...actual,
    useITGamesQuery: vi.fn(),
    useITGameCategoriesQuery: vi.fn(),
    useAdminITGamesQuery: vi.fn(),
    useITGameLogsQuery: vi.fn(),
    useITGameMutations: vi.fn(),
  };
});

vi.mock("@/pages/ITTechnology/components/GameUploadModal", () => ({
  GameUploadModal: () => null,
}));

const mockIsLoggedIn = vi.fn(() => true);

vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    isLoggedIn: mockIsLoggedIn,
  }),
}));

const failedQuery = {
  data: undefined,
  error: new Error("network unavailable"),
  isError: true,
  isFetching: false,
  isLoading: false,
  refetch: vi.fn(),
};

const categoriesQuery = {
  data: { categories: [] },
  error: null,
  isError: false,
  isFetching: false,
  isLoading: false,
  refetch: vi.fn(),
};

const game: GameResource = {
  id: 7,
  title: "测试游戏",
  description: "用于验证下载",
  category: "益智",
  filename: "test-game.zip",
  file_size: 1024,
  file_mime: "application/zip",
  file_sha256: "abc123",
  icon_url: null,
  download_count: 2,
  is_active: true,
  uploaded_by: 1,
  created_at: "2026-07-12T00:00:00Z",
  updated_at: "2026-07-12T00:00:00Z",
};

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

const renderWithClient = (
  children: React.ReactNode,
  queryClient = createQueryClient(),
) => ({
  queryClient,
  ...render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>,
  ),
});

describe("IT game pages", () => {
  beforeEach(() => {
    mockIsLoggedIn.mockReturnValue(true);
    vi.mocked(useITGamesQuery).mockReturnValue(failedQuery as never);
    vi.mocked(useAdminITGamesQuery).mockReturnValue(failedQuery as never);
    vi.mocked(useITGameCategoriesQuery).mockReturnValue(categoriesQuery as never);
    vi.mocked(useITGameLogsQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as never);
    vi.mocked(useITGameMutations).mockReturnValue({
      deleteGame: { mutateAsync: vi.fn() },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (window.URL as unknown as {
      createObjectURL?: (value: Blob) => string;
    }).createObjectURL;
    delete (window.URL as unknown as {
      revokeObjectURL?: (value: string) => void;
    }).revokeObjectURL;
  });

  it("shows a retryable error when the public game list fails", () => {
    renderWithClient(<GamesRepoPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("游戏资源加载失败");
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("shows a retryable error when the admin game list fails", () => {
    renderWithClient(<GamesManagerPage />);

    expect(screen.getByText("游戏资源加载失败")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "搜索游戏名称或简介" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "游戏分类" })).toBeInTheDocument();
  });

  it("keeps admin search and categories usable with an empty game library", async () => {
    const user = userEvent.setup();
    vi.mocked(useAdminITGamesQuery).mockReturnValue({
      ...categoriesQuery,
      data: { items: [], total: 0 },
    } as never);
    renderWithClient(<GamesManagerPage />);

    expect(screen.getByText("暂无游戏资源")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "搜索游戏名称或简介" });
    await user.type(search, "puzzle");
    expect(search).toHaveValue("puzzle");
    expect(screen.getByRole("combobox", { name: "游戏分类" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传" })).toBeEnabled();
  });

  it("downloads the original blob and refreshes IT game caches and detail", async () => {
    const user = userEvent.setup();
    const downloadBlob = new Blob(["game-data"], {
      type: "application/zip",
    });
    const createObjectURL = vi.fn((_value: Blob) => "blob:test-game");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(api.client, "get").mockResolvedValueOnce({
      data: downloadBlob,
    } as never);
    vi.spyOn(gamesApi, "get").mockResolvedValueOnce({
      ...game,
      download_count: 3,
    });

    const queryClient = createQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    renderWithClient(
      <GameDetailModal open onClose={vi.fn()} game={game} />,
      queryClient,
    );

    await user.click(screen.getByRole("button", { name: "下载" }));

    await waitFor(() => {
      expect(createObjectURL).toHaveBeenCalledOnce();
    });
    expect(createObjectURL.mock.calls[0][0]).toBe(downloadBlob);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: queryKeys.itGames.all,
    });
    expect(await screen.findByText("3 次下载")).toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-game");
  });

  it("replaces duplicate category dropdown with sort control and shows category pill counts", async () => {
    const user = userEvent.setup();
    const repoGames: GameResource[] = [
      {
        ...game,
        id: 1,
        title: "贪吃蛇寻路演示",
        category: "益智",
        file_size: 20 * 1024 * 1024,
        download_count: 50,
        created_at: "2026-11-23T01:00:00Z",
      },
      {
        ...game,
        id: 2,
        title: "键盘盲打挑战赛",
        category: "竞速",
        file_size: 5 * 1024 * 1024,
        download_count: 320,
        created_at: "2026-11-22T01:00:00Z",
      },
      {
        ...game,
        id: 3,
        title: "编码消消乐",
        category: "益智",
        file_size: 12 * 1024 * 1024,
        download_count: 140,
        created_at: "2026-11-21T01:00:00Z",
      },
    ];

    vi.mocked(useITGamesQuery).mockImplementation((params) => {
      const filtered = repoGames.filter(
        (item) => !params.category || item.category === params.category,
      );
      return {
        data: { items: filtered, total: filtered.length },
        error: null,
        isError: false,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      } as never;
    });
    vi.mocked(useITGameCategoriesQuery).mockReturnValue({
      ...categoriesQuery,
      data: { categories: ["竞速", "益智"] },
    } as never);

    renderWithClient(<GamesRepoPage />);

    // 顶栏不再保留重复的分类下拉框，而是提供排序选择器
    expect(
      screen.queryByRole("combobox", { name: "按分类筛选游戏" }),
    ).not.toBeInTheDocument();
    const sortTrigger = screen.getByRole("combobox", { name: "排序方式" });
    expect(sortTrigger).toBeInTheDocument();

    // 分类胶囊组展示精确数量提示并支持切换筛选
    const pillGroup = screen.getByRole("group", { name: "按分类筛选游戏" });
    expect(within(pillGroup).getByRole("button", { name: /全部s*3/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const puzzlePill = within(pillGroup).getByRole("button", { name: /益智s*2/ });
    expect(within(pillGroup).getByRole("button", { name: /竞速s*1/ })).toBeInTheDocument();

    // 按「最多下载」排序应把下载数最高的卡片排在最前
    await user.click(sortTrigger);
    await user.click(screen.getByRole("option", { name: "最多下载" }));
    const headingsAfterDownloadsSort = screen
      .getAllByRole("heading", { level: 3 })
      .map((el) => el.textContent);
    expect(headingsAfterDownloadsSort).toEqual([
      "键盘盲打挑战赛",
      "编码消消乐",
      "贪吃蛇寻路演示",
    ]);

    // 点击分类胶囊切换为「益智」
    await user.click(puzzlePill);
    expect(puzzlePill).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent),
    ).toEqual(["编码消消乐", "贪吃蛇寻路演示"]);
  });

  it("shows contextual no-results state with one-click filter clear", async () => {
    const user = userEvent.setup();
    vi.mocked(useITGamesQuery).mockImplementation((params) => {
      const items = params.category ? [] : [game];
      return {
        data: { items, total: items.length },
        error: null,
        isError: false,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      } as never;
    });
    vi.mocked(useITGameCategoriesQuery).mockReturnValue({
      ...categoriesQuery,
      data: { categories: ["益智", "动作"] },
    } as never);

    renderWithClient(<GamesRepoPage />);

    const pillGroup = screen.getByRole("group", { name: "按分类筛选游戏" });
    await user.click(within(pillGroup).getByRole("button", { name: /动作/ }));

    expect(screen.getByText("「动作」分类下暂无游戏资源")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清空筛选" }));
    expect(screen.getByRole("heading", { level: 3, name: "测试游戏" })).toBeInTheDocument();
  });

  it("renders structured metadata, SHA-256 copy feedback, and guest notice in GameDetailModal", async () => {
    const user = userEvent.setup();
    mockIsLoggedIn.mockReturnValue(false);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    renderWithClient(
      <GameDetailModal
        open
        onClose={vi.fn()}
        game={{
          ...game,
          file_sha256:
            "716bb892808fe76ae935363380ef60235316d81812d0ae5ccf64d40f4ee1fefd",
          updated_at: "2026-11-23T02:09:53Z",
        }}
      />,
    );

    expect(screen.getByText("ZIP")).toBeInTheDocument();
    expect(screen.getByText("更新日期")).toBeInTheDocument();
    expect(screen.getByText("上传时间")).toBeInTheDocument();
    expect(screen.getByText("test-game.zip")).toBeInTheDocument();
    expect(screen.getByText("下载需要登录账号")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "去登录" })).toBeInTheDocument();

    const copyBtn = screen.getByRole("button", { name: "复制 SHA-256 校验码" });
    await user.click(copyBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "716bb892808fe76ae935363380ef60235316d81812d0ae5ccf64d40f4ee1fefd",
      );
    });
    expect(copyBtn).toHaveTextContent("已复制");
  });
});
