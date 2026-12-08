import { useEffect, useState, type FC } from "react";
import { ListTree } from "lucide-react";
import type { NormalizedTocItem } from "../types";

type TocRailProps = {
  items: NormalizedTocItem[];
  currentPage: number;
  summary?: string;
  onJumpToPage: (pageNumber: number) => void;
};

type PinnedTocTarget = {
  index: number;
  page: number;
  reached: boolean;
};

const TocRail: FC<TocRailProps> = ({
  items,
  currentPage,
  summary,
  onJumpToPage,
}) => {
  const [pinned, setPinned] = useState<PinnedTocTarget | null>(null);

  useEffect(() => {
    setPinned(null);
  }, [items]);

  useEffect(() => {
    setPinned((prev) => {
      if (!prev) return null;
      if (currentPage === prev.page) {
        return prev.reached ? prev : { ...prev, reached: true };
      }
      return prev.reached ? null : prev;
    });
  }, [currentPage]);

  if (!items.length && !summary) return null;

  let activeIndex = -1;
  if (
    pinned &&
    pinned.page === currentPage &&
    items[pinned.index]?.pageNumber === currentPage
  ) {
    activeIndex = pinned.index;
  } else {
    const firstOnPage = items.findIndex((item) => item.pageNumber === currentPage);
    if (firstOnPage >= 0) {
      activeIndex = firstOnPage;
    } else {
      for (let i = 0; i < items.length; i += 1) {
        const p = items[i]?.pageNumber;
        if (p && p < currentPage) activeIndex = i;
      }
    }
  }

  return (
    <aside className="informatics-toc-rail" aria-label="讲义大纲">
      {summary ? (
        <div className="informatics-toc-summary">
          <div className="informatics-toc-heading">摘要</div>
          <p>{summary}</p>
        </div>
      ) : null}

      {items.length > 0 ? (
        <nav className="informatics-toc-nav" aria-label="章节大纲">
          <div className="informatics-toc-heading">
            <ListTree className="h-3.5 w-3.5" />
            <span>章节目录</span>
          </div>
          <ol className="informatics-toc-list">
            {items.map((item, idx) => {
              const clickable = typeof item.pageNumber === "number" && item.pageNumber > 0;
              const isActive = idx === activeIndex;
              return (
                <li key={`${idx}-${item.text}`}>
                  <button
                    type="button"
                    disabled={!clickable}
                    className={`informatics-toc-item level-${item.level}${isActive ? " is-active" : ""}`}
                    onClick={() => {
                      if (clickable && item.pageNumber) {
                        setPinned({
                          index: idx,
                          page: item.pageNumber,
                          reached: item.pageNumber === currentPage,
                        });
                        onJumpToPage(item.pageNumber);
                      }
                    }}
                    title={clickable ? `跳至第 ${item.pageNumber} 页` : item.text}
                  >
                    <span
                      className="informatics-outline-dot"
                      data-level={item.level}
                      aria-hidden="true"
                    />
                    <span className="informatics-toc-item-text">{item.text}</span>
                    {clickable ? (
                      <span className="informatics-toc-item-page">p.{item.pageNumber}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
    </aside>
  );
};

export default TocRail;
