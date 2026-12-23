import React, { useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom";
import { useVisualEngine } from "../context/VisualEngineContext";
import { CopySetupPromptButton } from "./CopySetupPromptButton";
import { copyPlainText } from "./setupPrompt";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

interface SetupWizardProps {
  isOpen: boolean;
  onClose: () => void;
}

interface GitHubCheck {
  success?: boolean;
  configured?: boolean;
  ok?: boolean;
  repo?: string;
  defaultBranch?: string;
  configuredBranch?: string;
  branchCount?: number;
  error?: string;
}

interface AiCheck {
  success?: boolean;
  answer?: string;
  message?: string;
  error?: string;
}

const PROVIDER_OPTIONS = [
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Anthropic" },
  { id: "gemini", label: "Gemini" }
];

const DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4.1-mini",
  anthropic: "claude-haiku-5-5",
  gemini: "gemini-3.5-flash-lite"
};

const GITHUB_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/;
const GITHUB_SSH = /^git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/;

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  backgroundColor: "#111114",
  color: "#fafafa",
  border: "1px solid #3f3f46",
  borderRadius: "6px",
  padding: "8px 10px",
  fontSize: "12px",
  outline: "none"
};

const primaryButton: React.CSSProperties = {
  backgroundColor: "#6366f1",
  color: "#ffffff",
  border: "none",
  borderRadius: "6px",
  padding: "8px 14px",
  fontSize: "12px",
  fontWeight: 700,
  cursor: "pointer"
};

const secondaryButton: React.CSSProperties = {
  backgroundColor: "#18181b",
  color: "#e4e4e7",
  border: "1px solid #3f3f46",
  borderRadius: "6px",
  padding: "8px 12px",
  fontSize: "12px",
  fontWeight: 600,
  cursor: "pointer"
};

export function SetupWizard({ isOpen, onClose }: SetupWizardProps) {
  const { saveSetup, testGitHubConnection, testAiSetup } = useVisualEngine();
  const [step, setStep] = useState(1);
  const [repoUrl, setRepoUrl] = useState("");
  const [token, setToken] = useState("");
  const [aiProvider, setAiProvider] = useState("openai");
  const [aiKey, setAiKey] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveResult, setSaveResult] = useState<{
    success: boolean;
    saved?: boolean;
    written?: boolean;
    mode?: string;
    message?: string;
    error?: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [githubResult, setGithubResult] = useState<GitHubCheck | null>(null);
  const [aiResult, setAiResult] = useState<AiCheck | null>(null);
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    if (isOpen) return;
    setStep(1);
    setRepoUrl("");
    setToken("");
    setAiProvider("openai");
    setAiKey("");
    setFieldErrors({});
    setSaveResult(null);
    setSaving(false);
    setChecking(false);
    setGithubResult(null);
    setAiResult(null);
    setCopyStatus("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const envText = useMemo(() => {
    const lines = [
      `GITHUB_REPO_URL=${repoUrl.trim()}`,
      `GITHUB_TOKEN=${token.trim()}`,
      `VISUALENGINE_AI_PROVIDER=${aiProvider}`,
      `VISUALENGINE_AI_API_KEY=${aiKey.trim()}`,
      `VISUALENGINE_AI_MODEL=${DEFAULT_MODELS[aiProvider] || "gpt-4.1-mini"}`
    ];
    return lines.join("\n");
  }, [repoUrl, token, aiProvider, aiKey]);

  if (!isOpen) return null;

  const validateStepOne = () => {
    const errors: Record<string, string> = {};
    const url = repoUrl.trim();
    if (!url) errors.repoUrl = "Repository URL is required.";
    else if (!(GITHUB_URL.test(url) || GITHUB_SSH.test(url))) {
      errors.repoUrl = "Repository URL must look like https://github.com/owner/repo.";
    }
    if (!token.trim()) errors.token = "GitHub token is required.";
    else if (token.trim().length > 500) errors.token = "GitHub token must be one line of plain text.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const validateStepTwo = () => {
    const errors: Record<string, string> = {};
    if (!aiProvider) errors.aiProvider = "AI provider is required.";
    if (!aiKey.trim()) errors.aiKey = "AI key is required.";
    else if (aiKey.trim().length > 500) errors.aiKey = "AI key must be one line of plain text.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const goNext = () => {
    if (step === 1 && !validateStepOne()) return;
    if (step === 2 && !validateStepTwo()) return;
    setFieldErrors({});
    setStep((s) => Math.min(3, s + 1));
  };

  const doSave = async () => {
    setSaving(true);
    setSaveResult(null);
    try {
      const data = await saveSetup({
        repoUrl: repoUrl.trim(),
        token: token.trim(),
        aiProvider,
        aiKey: aiKey.trim()
      });
      setSaveResult(data);
      if (!data.success && data.field) {
        setFieldErrors({ [data.field]: data.error || "Check this value." });
      } else {
        setFieldErrors({});
      }
      return data;
    } catch (err: any) {
      const data = { success: false, error: err?.message || "Could not reach the server." };
      setSaveResult(data);
      return data;
    } finally {
      setSaving(false);
    }
  };

  const runChecks = async () => {
    setChecking(true);
    setGithubResult(null);
    setAiResult(null);
    try {
      let current = saveResult;
      if (!current || !current.success) {
        current = await doSave();
      }
      if (!current || !current.success) return;
      const [github, ai] = await Promise.all([
        testGitHubConnection(),
        testAiSetup(aiProvider)
      ]);
      setGithubResult(github as GitHubCheck);
      setAiResult(ai as AiCheck);
    } catch (err: any) {
      setGithubResult({ success: false, error: err?.message || "Could not run the GitHub check." });
      setAiResult({ success: false, error: err?.message || "Could not run the AI check." });
    } finally {
      setChecking(false);
    }
  };

  const copyEnv = async () => {
    const ok = await copyPlainText(envText);
    setCopyStatus(ok ? "Copied the .env lines." : "Copy failed. Select the lines and copy them.");
  };

  const githubOk =
    !!githubResult &&
    githubResult.success !== false &&
    githubResult.ok === true &&
    githubResult.configured !== false;
  const aiOk = !!aiResult && aiResult.success !== false && !aiResult.error;

  const modal = (
    <div
      data-testid="setup-wizard-overlay"
      className="ve-global-modal"
      onClick={onClose}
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
        zIndex: 2147483647,
        fontFamily: "Inter, system-ui, sans-serif"
      }}
    >
      <div
        data-testid="setup-wizard"
        role="dialog"
        aria-modal="true"
        aria-label="Setup wizard"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(460px, calc(100vw - 24px))",
          maxHeight: "calc(100vh - 24px)",
          overflowY: "auto",
          boxSizing: "border-box",
          padding: "22px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          backgroundColor: "#09090b",
          border: "1px solid #27272a",
          borderRadius: "12px",
          color: "#fafafa",
          boxShadow: "0 20px 40px rgba(0,0,0,0.7)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div>
            <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#22d3ee" }}>Setup wizard</h3>
            <div data-testid="setup-step-label" style={{ fontSize: "11px", color: "#a1a1aa", marginTop: "3px" }}>
              Step {step} of 3
            </div>
          </div>
          <button
            type="button"
            data-testid="setup-wizard-close"
            onClick={onClose}
            aria-label="Close setup wizard"
            style={secondaryButton}
          >
            Close
          </button>
        </div>

        {step === 1 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ fontSize: "13px", fontWeight: 700 }}>GitHub repository</div>
            <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
              Enter your repository URL and a GitHub token with write access. On localhost the values go into
              your .env file. The token never comes back to this page.
            </p>
            <label htmlFor="ve-setup-repo-url" style={{ fontSize: "12px", color: "#e4e4e7", display: "flex", flexDirection: "column", gap: "4px" }}>
              Repository URL
              <input
                id="ve-setup-repo-url"
                data-testid="setup-repo-url"
                type="text"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                autoComplete="off"
                style={inputStyle}
              />
            </label>
            {fieldErrors.repoUrl && (
              <div data-testid="setup-error-repoUrl" style={{ fontSize: "11px", color: "#fca5a5" }}>
                {fieldErrors.repoUrl}
              </div>
            )}
            <label htmlFor="ve-setup-token" style={{ fontSize: "12px", color: "#e4e4e7", display: "flex", flexDirection: "column", gap: "4px" }}>
              GitHub token
              <input
                id="ve-setup-token"
                data-testid="setup-github-token"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_..."
                autoComplete="off"
                style={inputStyle}
              />
            </label>
            {fieldErrors.token && (
              <div data-testid="setup-error-token" style={{ fontSize: "11px", color: "#fca5a5" }}>
                {fieldErrors.token}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ fontSize: "13px", fontWeight: 700 }}>AI provider</div>
            <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
              Pick your AI provider and paste its API key. The key stays on the server and is never sent to
              this page.
            </p>
            <div style={{ fontSize: "12px", color: "#e4e4e7", display: "flex", flexDirection: "column", gap: "4px" }}>
              <span id="ve-setup-ai-provider-label">Provider</span>
              <Select value={aiProvider} onValueChange={setAiProvider}>
                <SelectTrigger
                  id="ve-setup-ai-provider"
                  data-testid="setup-ai-provider"
                  aria-labelledby="ve-setup-ai-provider-label"
                  style={{ ...inputStyle, width: "100%", height: "34px" }}
                >
                  <SelectValue placeholder="Choose provider" />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDER_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.id}
                      value={option.id}
                      data-testid={`setup-provider-option-${option.id}`}
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {fieldErrors.aiProvider && (
              <div data-testid="setup-error-aiProvider" style={{ fontSize: "11px", color: "#fca5a5" }}>
                {fieldErrors.aiProvider}
              </div>
            )}
            <label htmlFor="ve-setup-ai-key" style={{ fontSize: "12px", color: "#e4e4e7", display: "flex", flexDirection: "column", gap: "4px" }}>
              AI API key
              <input
                id="ve-setup-ai-key"
                data-testid="setup-ai-key"
                type="password"
                value={aiKey}
                onChange={(e) => setAiKey(e.target.value)}
                placeholder="sk-..."
                autoComplete="off"
                style={inputStyle}
              />
            </label>
            {fieldErrors.aiKey && (
              <div data-testid="setup-error-aiKey" style={{ fontSize: "11px", color: "#fca5a5" }}>
                {fieldErrors.aiKey}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ fontSize: "13px", fontWeight: 700 }}>Save and check</div>
            <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
              Save the values, then check the GitHub connection and a small AI call. On a deployed host the
              server may not be able to write .env, so the values are shown to copy instead.
            </p>
            <div
              data-testid="setup-summary"
              style={{
                backgroundColor: "#111114",
                border: "1px solid #27272a",
                borderRadius: "8px",
                padding: "10px 12px",
                fontSize: "12px",
                lineHeight: "1.6",
                fontFamily: "monospace",
                color: "#a1a1aa",
                wordBreak: "break-word"
              }}
            >
              <div>Repo: {repoUrl.trim() || "(missing)"}</div>
              <div>Token: {token.trim() ? "••••" + token.trim().slice(-4) : "(missing)"}</div>
              <div>AI: {aiProvider} / {aiKey.trim() ? "key set" : "(missing key)"}</div>
            </div>

            {saveResult && (
              <div
                data-testid="setup-save-result"
                style={{
                  backgroundColor: "#111114",
                  border: `1px solid ${saveResult.success ? "#166534" : "#7f1d1d"}`,
                  borderRadius: "8px",
                  padding: "10px 12px",
                  fontSize: "12px",
                  lineHeight: "1.5",
                  color: saveResult.success ? "#4ade80" : "#fca5a5",
                  wordBreak: "break-word"
                }}
              >
                {saveResult.success
                  ? saveResult.message || "Saved."
                  : saveResult.error || "Could not save the values."}
              </div>
            )}

            {saveResult && saveResult.success && (saveResult.mode === "copy" || !saveResult.written) && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ fontSize: "12px", color: "#fde047" }}>
                  Copy these lines into your server .env file, then restart the server:
                </div>
                <textarea
                  data-testid="setup-copy-env"
                  readOnly
                  aria-label="Environment values to copy"
                  value={envText}
                  rows={5}
                  onFocus={(e) => e.currentTarget.select()}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    backgroundColor: "#111114",
                    color: "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "8px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    resize: "vertical"
                  }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <button type="button" data-testid="setup-copy-env-button" onClick={copyEnv} style={secondaryButton}>
                    Copy .env lines
                  </button>
                  {copyStatus && (
                    <span data-testid="setup-copy-env-status" style={{ fontSize: "11px", color: "#4ade80" }}>
                      {copyStatus}
                    </span>
                  )}
                </div>
              </div>
            )}

            {(githubResult || aiResult || checking) && (
              <div
                data-testid="setup-check-results"
                style={{
                  backgroundColor: "#111114",
                  border: "1px solid #27272a",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  fontSize: "12px",
                  lineHeight: "1.6",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  wordBreak: "break-word"
                }}
              >
                {checking && <div style={{ color: "#a1a1aa" }}>Running checks...</div>}
                {githubResult && (
                  <div data-testid="setup-github-result" style={{ color: githubOk ? "#4ade80" : "#fca5a5" }}>
                    {githubOk
                      ? `GitHub check passed: ${githubResult.repo || "repository"} (${githubResult.branchCount ?? 0} branches).`
                      : `GitHub check failed: ${githubResult.error || "Check the token and repository."}`}
                  </div>
                )}
                {aiResult && (
                  <div data-testid="setup-ai-result" style={{ color: aiOk ? "#4ade80" : "#fca5a5" }}>
                    {aiOk
                      ? `AI check passed: ${aiResult.answer || aiResult.message || "The model replied."}`
                      : `AI check failed: ${aiResult.error || "Check the AI key and provider."}`}
                  </div>
                )}
              </div>
            )}

            <CopySetupPromptButton testId="setup-copy-prompt-button" />
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", borderTop: "1px solid #27272a", paddingTop: "12px" }}>
          <div style={{ display: "flex", gap: "8px" }}>
            {step > 1 && (
              <button
                type="button"
                data-testid="setup-back-button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                style={secondaryButton}
              >
                Back
              </button>
            )}
            {step < 3 && (
              <button type="button" data-testid="setup-next-button" onClick={goNext} style={primaryButton}>
                Next
              </button>
            )}
          </div>
          {step === 3 && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                data-testid="setup-save-button"
                onClick={() => void doSave()}
                disabled={saving || checking}
                style={{ ...secondaryButton, opacity: saving || checking ? 0.6 : 1 }}
              >
                {saving ? "Saving..." : "Save to .env"}
              </button>
              <button
                type="button"
                data-testid="setup-check-button"
                onClick={() => void runChecks()}
                disabled={saving || checking}
                style={{ ...primaryButton, opacity: saving || checking ? 0.6 : 1 }}
              >
                {checking ? "Checking..." : "Check connection"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return ReactDOM.createPortal(modal, document.body);
  }
  return modal;
}
