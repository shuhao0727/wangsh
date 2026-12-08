/**
 * 小组讨论侧边面板 — 小组列表查询、班级筛选、创建与加入冷却锁管理
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { showMessage } from "@/lib/toast";
import {
  groupDiscussionApi,
  type GroupDiscussionGroup,
  type GroupDiscussionPublicConfig,
} from "@services/agents";
import { logger } from "@services/logger";
import {
  getJoinLockRemainingSeconds,
  parseJoinLockHint,
  type JoinLockHint,
} from "../groupDiscussionJoinLock";

interface UseGroupDiscoveryParams {
  open: boolean;
  view: "intro" | "chat";
  isAuthenticated: boolean;
  isAdmin: boolean;
  initialGroupNo: string;
  onJoined: (data: { session_id: number; group_no: string; group_name?: string | null }) => void;
}

export function useGroupDiscovery({
  open,
  view,
  isAuthenticated,
  isAdmin,
  initialGroupNo,
  onJoined,
}: UseGroupDiscoveryParams) {
  const [config, setConfig] = useState<GroupDiscussionPublicConfig>({
    enabled: true,
    join_lock_seconds: 180,
    rate_limit_seconds: 5,
  });
  const [filterDate, setFilterDate] = useState<string | null>(() => dayjs().format("YYYY-MM-DD"));
  const [filterClass, setFilterClass] = useState<string | null>(null);
  const [classList, setClassList] = useState<string[]>([]);

  const [introMode, setIntroMode] = useState<"join" | "create">("join");
  const [createGroupNo, setCreateGroupNo] = useState("");
  const [createGroupName, setCreateGroupName] = useState("");
  const [createClassName, setCreateClassName] = useState("");

  const [groups, setGroups] = useState<GroupDiscussionGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [joinLockHint, setJoinLockHint] = useState<JoinLockHint | null>(null);
  const [joinLockRemaining, setJoinLockRemaining] = useState(0);
  const [joiningTarget, setJoiningTarget] = useState<string | null>(null);
  const joiningRef = useRef(false);
  const lastJoinedGroupNoRef = useRef<string>(initialGroupNo);

  useEffect(() => {
    void groupDiscussionApi.getPublicConfig().then((res) => {
      if (res.success) {
        setConfig(res.data);
      }
    });
  }, []);

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      void groupDiscussionApi
        .adminListClasses({ date: filterDate || undefined })
        .then((res) => {
          if (res.success) {
            setClassList(res.data);
          }
        });
      return;
    }
    setClassList([]);
    setFilterClass(null);
  }, [isAuthenticated, isAdmin, filterDate]);

  useEffect(() => {
    if (filterClass && !classList.includes(filterClass)) {
      setFilterClass(null);
    }
  }, [filterClass, classList]);

  useEffect(() => {
    if (!isAdmin || introMode !== "create") return;
    const existing = String(createClassName || "").trim();
    if (existing) return;
    const fallbackClass = String(filterClass || classList[0] || "").trim();
    if (fallbackClass) {
      setCreateClassName(fallbackClass);
    }
  }, [isAdmin, introMode, filterClass, classList, createClassName]);

  useEffect(() => {
    if (!joinLockHint) {
      setJoinLockRemaining(0);
      return;
    }
    const syncRemaining = () => {
      const remaining = getJoinLockRemainingSeconds(joinLockHint);
      setJoinLockRemaining(remaining);
      if (remaining <= 0) {
        setJoinLockHint(null);
      }
    };
    syncRemaining();
    const timer = window.setInterval(syncRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [joinLockHint]);

  const fetchGroups = useCallback(async () => {
    if (!open || view !== "intro") return;
    setGroupsLoading(true);
    try {
      const res = await groupDiscussionApi.listGroups({
        keyword: searchKeyword,
        limit: 100,
        date: filterDate || undefined,
        className: filterClass || undefined,
      });
      if (res.success) {
        setGroups(res.data.items || []);
      }
    } finally {
      setGroupsLoading(false);
    }
  }, [open, view, searchKeyword, filterDate, filterClass]);

  useEffect(() => {
    if (introMode !== "join") return;
    const timer = window.setTimeout(() => {
      void fetchGroups();
    }, searchKeyword.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [introMode, fetchGroups, searchKeyword]);

  const handleJoinOrCreate = useCallback(
    async (values: { groupNo: string; groupName?: string; className?: string }) => {
      if (joiningRef.current) return;
      const targetGroupNo = String(values.groupNo || "").trim();
      if (!isAdmin && joinLockHint && joinLockRemaining > 0) {
        const lockedNo = joinLockHint.lockedGroupNo;
        if (!lockedNo || targetGroupNo !== lockedNo) {
          showMessage.warning(
            lockedNo
              ? `组号已锁定为 ${lockedNo} 组，请在 ${joinLockRemaining} 秒后再切换，或直接加入 ${lockedNo} 组`
              : `切换小组冷却中，请在 ${joinLockRemaining} 秒后再试`,
          );
          return;
        }
      }
      if (isAdmin && !String(values.className || "").trim()) {
        showMessage.error("请先填写班级");
        return;
      }

      joiningRef.current = true;
      setJoiningTarget(targetGroupNo || "__create__");
      try {
        const res = await groupDiscussionApi.join({
          groupNo: targetGroupNo,
          groupName: values.groupName,
          className: values.className,
        });

        if (!res.success) {
          const parsedHint = parseJoinLockHint(
            res.message,
            Date.now(),
            lastJoinedGroupNoRef.current,
          );
          if (parsedHint) {
            setJoinLockHint(parsedHint);
          }
          showMessage.error(res.message || "操作失败");
          return;
        }

        const { session_id, group_no, group_name } = res.data;
        setJoinLockHint(null);
        lastJoinedGroupNoRef.current = group_no;
        onJoined({ session_id, group_no, group_name });
      } catch (err) {
        logger.error(err);
      } finally {
        joiningRef.current = false;
        setJoiningTarget(null);
      }
    },
    [isAdmin, joinLockHint, joinLockRemaining, onJoined],
  );

  const handleCreateSubmit = useCallback(async () => {
    const groupNo = createGroupNo.trim();
    const groupName = createGroupName.trim();
    const targetClass = createClassName.trim();
    if (isAdmin && !targetClass) {
      showMessage.error("请先填写班级");
      return;
    }
    if (!groupNo) {
      showMessage.error("请输入组号");
      return;
    }
    if (!/^\d+$/.test(groupNo)) {
      showMessage.error("组号只能包含数字");
      return;
    }
    if (!groupName) {
      showMessage.error("请输入组名");
      return;
    }
    await handleJoinOrCreate({
      groupNo,
      groupName,
      className: targetClass || undefined,
    });
  }, [isAdmin, createGroupNo, createGroupName, createClassName, handleJoinOrCreate]);

  const clearJoinLock = useCallback(() => {
    setJoinLockHint(null);
    setJoinLockRemaining(0);
  }, []);

  const resetDiscoveryState = useCallback((nextGroupNo: string) => {
    lastJoinedGroupNoRef.current = nextGroupNo;
    joiningRef.current = false;
    setJoiningTarget(null);
    setJoinLockHint(null);
    setJoinLockRemaining(0);
  }, []);

  const recordLastJoinedGroup = useCallback((groupNo: string) => {
    lastJoinedGroupNoRef.current = groupNo;
  }, []);

  return {
    config,
    filterDate,
    setFilterDate,
    filterClass,
    setFilterClass,
    classList,
    introMode,
    setIntroMode,
    createGroupNo,
    setCreateGroupNo,
    createGroupName,
    setCreateGroupName,
    createClassName,
    setCreateClassName,
    groups,
    groupsLoading,
    searchKeyword,
    setSearchKeyword,
    joinLockHint,
    joinLockRemaining,
    joiningTarget,
    fetchGroups,
    handleJoinOrCreate,
    handleCreateSubmit,
    clearJoinLock,
    resetDiscoveryState,
    recordLastJoinedGroup,
  };
}
