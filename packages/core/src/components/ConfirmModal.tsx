import React from "react";
import ReactDOM from "react-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

export interface ChangePreviewItem {
  id: string;
  /** The file this change goes to. Empty means page data or layout. */
  filePath?: string;
  label: string;
  oldValue?: string;
  newValue?: string;
  kind: "text" | "db" | "layout" | "style" | "class" | "link";
}

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  status?: "confirm" | "loading" | "success" | "error";
  branch?: string;
  targetBranch?: string | null;
  pullRequestUrl?: string | null;
  /** Branches the pull request can merge into. Shown when the list is defined. */
  branchOptions?: string[];
  branchLoading?: boolean;
  branchError?: string | null;
  selectedBranch?: string;
  onBranchChange?: (branch: string) => void;
  /** Pull request title and note. Shown in the publish dialog. */
  prTitle?: string;
  prNote?: string;
  onPrTitleChange?: (value: string) => void;
  onPrNoteChange?: (value: string) => void;
  /** Name shown in the publish dialog and added to the PR body. */
  authorName?: string;
  /** Draft comments listed in the publish dialog and added to the PR body. */
  comments?: Array<{ id?: string; veId?: string; element?: string; text: string; author?: string }>;
  /** Read-only list of changes for the publish dialog. */
  changes?: ChangePreviewItem[];
  inputsDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  status = "confirm",
  branch,
  targetBranch,
  pullRequestUrl,
  branchOptions,
  branchLoading = false,
  branchError,
  selectedBranch,
  onBranchChange,
  prTitle,
  prNote,
  onPrTitleChange,
  onPrNoteChange,
  authorName,
  comments,
  changes,
  inputsDisabled = false,
  onConfirm,
  onCancel
}: ConfirmModalProps) {
  // Escape closes the dialog when not loading.
  React.useEffect(() => {
    if (!isOpen || status === "loading") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, status, onCancel]);

  if (!isOpen) return null;

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    backgroundColor: "#111114",
    color: "#fafafa",
    border: "1px solid #3f3f46",
    borderRadius: "6px",
    padding: "8px 10px",
    fontSize: "13px",
    fontFamily: "Inter, system-ui, sans-serif",
    outline: "none",
    opacity: inputsDisabled ? 0.6 : 1
  };

  // Group the preview rows by file so long lists stay easy to read.
  const changeGroups: Array<{ group: string; items: ChangePreviewItem[] }> = [];
  if (changes && changes.length > 0) {
    const byGroup = new Map<string, ChangePreviewItem[]>();
    for (const item of changes) {
      const group = item.filePath || "Page data and layout";
      const list = byGroup.get(group) || [];
      list.push(item);
      byGroup.set(group, list);
    }
    for (const [group, items] of byGroup) changeGroups.push({ group, items });
  }

  const modal = (
    <div
      data-testid="confirm-modal-overlay"
      className="ve-global-modal"
      onClick={() => {
        if (status !== "loading") onCancel();
      }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "12px",
        zIndex: 2147483647
      }}
    >
      <style>{`@keyframes ve-spin { to { transform: rotate(360deg); } }`}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: "min(460px, calc(100vw - 24px))",
          maxHeight: "calc(100vh - 24px)",
          overflowY: "auto",
          boxSizing: "border-box",
          padding: "22px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          backgroundColor: "#09090b",
          border: "1px solid #27272a",
          borderRadius: "12px",
          color: "#fafafa",
          boxShadow: "0 20px 40px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)",
          fontFamily: "Inter, system-ui, sans-serif"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {status === "loading" ? (
            <span
              style={{
                width: "18px",
                height: "18px",
                borderRadius: "50%",
                border: "2.5px solid rgba(34, 211, 238, 0.25)",
                borderTopColor: "#22d3ee",
                animation: "ve-spin 0.8s linear infinite",
                flexShrink: 0
              }}
            />
          ) : (
            <span style={{ fontSize: "20px" }}>
              {status === "success" ? "✅" : status === "error" ? "❌" : "⚠️"}
            </span>
          )}
          <h3
            style={{
              fontSize: "16px",
              fontWeight: 700,
              margin: 0,
              color:
                status === "success"
                  ? "#4ade80"
                  : status === "error"
                    ? "#f87171"
                    : "#22d3ee"
            }}
          >
            {title}
          </h3>
        </div>

        <p
          style={{
            fontSize: "14px",
            color: "#d4d4d8",
            lineHeight: "1.5",
            margin: 0,
            wordBreak: "break-word"
          }}
        >
          {message}
        </p>

        {status === "confirm" && changes && (
          <div
            data-testid="confirm-modal-changes"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              backgroundColor: "#111114",
              border: "1px solid #27272a",
              borderRadius: "8px",
              padding: "10px 12px",
              maxHeight: "170px",
              overflowY: "auto"
            }}
          >
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#a1a1aa" }}>
              Changes in this publish
            </div>
            {changeGroups.length === 0 ? (
              <div data-testid="confirm-modal-no-changes" style={{ fontSize: "12px", color: "#a1a1aa" }}>
                No file changes
              </div>
            ) : (
              changeGroups.map(({ group, items }) => (
                <div key={group} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#71717a",
                      fontFamily: "monospace",
                      wordBreak: "break-all"
                    }}
                  >
                    {group}
                  </div>
                  {items.map((item) => (
                    <div
                      key={item.id}
                      data-testid="confirm-modal-change-row"
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "1px",
                        fontSize: "12px",
                        color: "#d4d4d8",
                        paddingLeft: "6px",
                        borderLeft: "2px solid #3f3f46"
                      }}
                    >
                      <span style={{ color: "#e4e4e7", fontWeight: 600 }}>{item.label}</span>
                      {item.oldValue !== undefined && item.oldValue !== item.newValue ? (
                        <span style={{ fontFamily: "monospace", fontSize: "11px", wordBreak: "break-word" }}>
                          <span style={{ color: "#f87171" }}>{item.oldValue}</span>
                          <span style={{ color: "#71717a" }}> → </span>
                          <span style={{ color: "#4ade80" }}>{item.newValue ?? ""}</span>
                        </span>
                      ) : (
                        <span style={{ fontFamily: "monospace", fontSize: "11px", color: "#a1a1aa", wordBreak: "break-word" }}>
                          {item.newValue ?? item.oldValue ?? ""}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        )}

        {status === "confirm" && comments && comments.length > 0 && (
          <div
            data-testid="confirm-modal-comments"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              backgroundColor: "#111114",
              border: "1px solid #27272a",
              borderRadius: "8px",
              padding: "10px 12px",
              maxHeight: "140px",
              overflowY: "auto"
            }}
          >
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#a1a1aa" }}>
              Draft comments ({comments.length})
            </div>
            {comments.map((comment, index) => (
              <div
                key={comment.id || index}
                data-testid="confirm-modal-comment-row"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1px",
                  fontSize: "12px",
                  color: "#d4d4d8",
                  paddingLeft: "6px",
                  borderLeft: "2px solid #f59e0b"
                }}
              >
                <span style={{ fontSize: "11px", color: "#fbbf24", fontWeight: 600 }}>
                  {comment.element || "Element"}
                </span>
                <span style={{ wordBreak: "break-word" }}>{comment.text}</span>
                {comment.author ? (
                  <span style={{ fontSize: "11px", color: "#71717a" }}>by {comment.author}</span>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {status === "confirm" && authorName && authorName.trim() && (
          <div data-testid="confirm-modal-author" style={{ fontSize: "12px", color: "#a1a1aa" }}>
            Publishing as: <span style={{ color: "#e4e4e7", fontWeight: 600 }}>{authorName.trim()}</span>
          </div>
        )}

        {status === "confirm" && prTitle !== undefined && (onPrTitleChange || onPrNoteChange) && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label
                htmlFor="ve-confirm-pr-title"
                style={{ fontSize: "12px", fontWeight: 600, color: "#a1a1aa" }}
              >
                Pull request title
              </label>
              <input
                id="ve-confirm-pr-title"
                data-testid="confirm-modal-title"
                type="text"
                maxLength={120}
                value={prTitle ?? ""}
                disabled={inputsDisabled}
                onChange={(e) => onPrTitleChange?.(e.target.value)}
                placeholder="VisualEngine: visual edits"
                style={inputStyle}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              <label
                htmlFor="ve-confirm-pr-note"
                style={{ fontSize: "12px", fontWeight: 600, color: "#a1a1aa" }}
              >
                Note for reviewers (optional)
              </label>
              <textarea
                id="ve-confirm-pr-note"
                data-testid="confirm-modal-note"
                rows={3}
                maxLength={500}
                value={prNote ?? ""}
                disabled={inputsDisabled}
                onChange={(e) => onPrNoteChange?.(e.target.value)}
                placeholder="Say why this change was made."
                style={{ ...inputStyle, resize: "vertical", minHeight: "64px" }}
              />
            </div>
          </div>
        )}

        {status === "confirm" && (branchOptions !== undefined || branchLoading || branchError) && (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label
              htmlFor="ve-confirm-target-branch"
              style={{ fontSize: "12px", fontWeight: 600, color: "#a1a1aa" }}
            >
              Merge pull request into
            </label>
            {branchLoading ? (
              <div
                data-testid="confirm-modal-branch-loading"
                style={{ fontSize: "13px", color: "#a1a1aa", padding: "8px 0" }}
              >
                Loading branches from GitHub...
              </div>
            ) : branchOptions && branchOptions.length > 0 ? (
              <Select
                value={selectedBranch || branchOptions[0]}
                onValueChange={(value) => onBranchChange?.(value)}
                disabled={inputsDisabled}
              >
                <SelectTrigger
                  id="ve-confirm-target-branch"
                  data-testid="confirm-modal-branch"
                  aria-label="Merge pull request into"
                  style={{ width: "100%", height: "36px", fontFamily: "monospace", fontSize: "13px" }}
                >
                  <SelectValue placeholder={branchOptions[0]} />
                </SelectTrigger>
                <SelectContent>
                  {branchOptions.map((name) => (
                    <SelectItem key={name} value={name} data-testid={`confirm-branch-option-${name}`}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div style={{ fontSize: "13px", color: "#a1a1aa" }}>
                No branches loaded. Publish uses the configured default branch.
              </div>
            )}
            {branchOptions && branchOptions.length > 0 && !branchError && (
              <span style={{ fontSize: "11px", color: "#71717a" }}>
                Live list from GitHub. Your last branch is picked first when it still exists.
              </span>
            )}
            {branchError && (
              <span data-testid="confirm-modal-branch-error" style={{ fontSize: "12px", color: "#fbbf24" }}>
                {branchError}
              </span>
            )}
          </div>
        )}

        {status === "success" && branch && (
          <div
            style={{
              backgroundColor: "#111114",
              border: "1px solid #27272a",
              borderRadius: "8px",
              padding: "10px 12px",
              fontSize: "12px",
              fontFamily: "monospace",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}
          >
            <div>
              <span style={{ color: "#71717a" }}>Branch: </span>
              <span style={{ color: "#22d3ee", fontWeight: 600 }}>{branch}</span>
            </div>
            {targetBranch && (
              <div>
                <span style={{ color: "#71717a" }}>Merge into: </span>
                <span data-testid="confirm-modal-target-branch" style={{ color: "#4ade80", fontWeight: 600 }}>
                  {targetBranch}
                </span>
              </div>
            )}
            {pullRequestUrl && (
              <a
                href={pullRequestUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#818cf8", textDecoration: "underline", fontWeight: 600 }}
              >
                View Pull Request on GitHub →
              </a>
            )}
          </div>
        )}

        {status !== "loading" && (
          <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: "12px", marginTop: "4px" }}>
            {status === "confirm" ? (
              <>
                <button
                  data-testid="confirm-modal-cancel"
                  onClick={onCancel}
                  style={{
                    backgroundColor: "#18181b",
                    color: "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "8px 16px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  Cancel
                </button>
                <button
                  data-testid="confirm-modal-confirm"
                  onClick={onConfirm}
                  disabled={branchLoading}
                  style={{
                    backgroundColor: "#6366f1",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "8px 18px",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: branchLoading ? "not-allowed" : "pointer",
                    opacity: branchLoading ? 0.5 : 1,
                    boxShadow: "0 0 12px rgba(99, 102, 241, 0.4)"
                  }}
                >
                  Confirm
                </button>
              </>
            ) : (
              <button
                data-testid="confirm-modal-close"
                onClick={onCancel}
                style={{
                  backgroundColor: "#6366f1",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "8px 18px",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer"
                }}
              >
                Done
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return ReactDOM.createPortal(modal, document.body);
  }
  return modal;
}
