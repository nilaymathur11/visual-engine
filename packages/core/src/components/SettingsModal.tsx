import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import { useVisualEngine } from "../context/VisualEngineContext";
import type { AiChoices } from "@visualengine/types";
import { CopySetupPromptButton } from "./CopySetupPromptButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface GitHubCheckResult {
  success?: boolean;
  configured?: boolean;
  ok?: boolean;
  repo?: string;
  defaultBranch?: string;
  configuredBranch?: string;
  branchCount?: number;
  error?: string;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const {
    testGitHubConnection,
    getAiChoices,
    aiProvider,
    aiModel,
    setAiSelection,
    editorName,
    setEditorName,
    setSetupOpen
  } = useVisualEngine();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<GitHubCheckResult | null>(null);
  const [aiChoices, setAiChoices] = useState<AiChoices | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiLoadError, setAiLoadError] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState("");
  const [selectedModel, setSelectedModel] = useState("");

  // Load the provider list and model names that the server allows.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setAiLoading(true);
    setAiLoadError(null);
    (async () => {
      try {
        const data = await getAiChoices();
        if (cancelled) return;
        if (!data || !Array.isArray(data.providers) || data.providers.length === 0) {
          setAiLoadError(data?.error || "Could not load AI providers.");
          setAiChoices(null);
          return;
        }
        setAiChoices(data);
        const providers = data.providers;
        const provider =
          providers.find((p) => p.id === aiProvider)?.id || data.defaultProvider;
        const providerEntry =
          providers.find((p) => p.id === provider) || providers[0];
        const models = providerEntry?.models || [];
        let model = models.includes(aiModel) ? aiModel : "";
        if (!model) {
          model =
            providerEntry?.id === data.defaultProvider && models.includes(data.defaultModel)
              ? data.defaultModel
              : models[0] || "";
        }
        setSelectedProvider(providerEntry?.id || "");
        setSelectedModel(model);
      } catch (err: any) {
        if (!cancelled) setAiLoadError(err?.message || "Could not load AI providers.");
      } finally {
        if (!cancelled) setAiLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setChecking(false);
      setResult(null);
    }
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

  if (!isOpen) return null;

  const runCheck = async () => {
    setChecking(true);
    setResult(null);
    try {
      const data = await testGitHubConnection();
      setResult(data);
    } catch (err: any) {
      setResult({ success: false, error: err?.message || "Could not reach the server." });
    } finally {
      setChecking(false);
    }
  };

  const currentModels =
    aiChoices?.providers.find((p) => p.id === selectedProvider)?.models || [];

  const handleProviderChange = (providerId: string) => {
    const entry = aiChoices?.providers.find((p) => p.id === providerId);
    const models = entry?.models || [];
    const model =
      providerId === aiChoices?.defaultProvider && models.includes(aiChoices?.defaultModel || "")
        ? aiChoices?.defaultModel || ""
        : models[0] || "";
    setSelectedProvider(providerId);
    setSelectedModel(model);
    if (model) setAiSelection(providerId, model);
  };

  const handleModelChange = (model: string) => {
    setSelectedModel(model);
    if (selectedProvider && model) setAiSelection(selectedProvider, model);
  };

  const ok = result?.success !== false && result?.ok === true && result?.configured !== false;
  const errorText =
    result && !ok
      ? result.error || "GitHub check failed. Check the server settings."
      : null;

  const modal = (
    <div
      data-testid="settings-modal-overlay"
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
        zIndex: 2147483647
      }}
    >
      <div
        data-testid="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Studio Settings"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(440px, calc(100vw - 24px))",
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0, color: "#22d3ee" }}>
            Studio Settings
          </h3>
          <button
            type="button"
            data-testid="settings-modal-close"
            onClick={onClose}
            aria-label="Close settings"
            style={{
              backgroundColor: "#18181b",
              color: "#e4e4e7",
              border: "1px solid #3f3f46",
              borderRadius: "6px",
              padding: "5px 10px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            Close
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            borderBottom: "1px solid #27272a",
            paddingBottom: "16px"
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e4e4e7" }}>Setup</div>
          <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
            Use the setup wizard to save GitHub and AI values on localhost, or copy them on a deployed
            host. You can also copy one setup prompt for another AI tool. The prompt has no secrets.
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              data-testid="open-setup-wizard-from-settings"
              onClick={() => {
                onClose();
                setSetupOpen(true);
              }}
              style={{
                backgroundColor: "#6366f1",
                color: "#ffffff",
                border: "none",
                borderRadius: "6px",
                padding: "7px 12px",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              Open setup wizard
            </button>
          </div>
          <CopySetupPromptButton />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <label
            htmlFor="ve-editor-name"
            style={{ fontSize: "13px", fontWeight: 700, color: "#e4e4e7" }}
          >
            Your name
          </label>
          <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
            Your name goes on each draft, edit log line, change history row and the pull
            request body. It stays in this browser.
          </p>
          <input
            id="ve-editor-name"
            data-testid="settings-name-input"
            type="text"
            maxLength={80}
            value={editorName}
            onChange={(e) => setEditorName(e.target.value)}
            placeholder="e.g. Alex"
            autoComplete="off"
            style={{
              backgroundColor: "#111114",
              color: "#fafafa",
              border: "1px solid #3f3f46",
              borderRadius: "6px",
              padding: "8px 10px",
              fontSize: "13px",
              outline: "none"
            }}
          />
          <div data-testid="settings-name-saved" style={{ fontSize: "11px", color: "#4ade80" }}>
            {editorName.trim() ? `Saved in this browser as ${editorName.trim()}` : "Saved in this browser"}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            borderTop: "1px solid #27272a",
            paddingTop: "16px"
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e4e4e7" }}>
            GitHub connection
          </div>
          <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
            Check that the server token can read your repository. The token stays on the server
            and is never sent to this page.
          </p>
          <button
            type="button"
            data-testid="github-check-button"
            onClick={runCheck}
            disabled={checking}
            style={{
              alignSelf: "flex-start",
              backgroundColor: checking ? "#27272a" : "#6366f1",
              color: checking ? "#a1a1aa" : "#ffffff",
              border: "none",
              borderRadius: "6px",
              padding: "8px 14px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: checking ? "not-allowed" : "pointer",
              opacity: checking ? 0.7 : 1,
              boxShadow: checking ? "none" : "0 0 12px rgba(99, 102, 241, 0.35)"
            }}
          >
            {checking ? "Checking..." : "Test GitHub connection"}
          </button>

          {result && (
            <div
              data-testid="github-check-result"
              style={{
                backgroundColor: "#111114",
                border: `1px solid ${ok ? "#166534" : "#7f1d1d"}`,
                borderRadius: "8px",
                padding: "10px 12px",
                fontSize: "12px",
                lineHeight: "1.6",
                fontFamily: "monospace",
                display: "flex",
                flexDirection: "column",
                gap: "3px",
                wordBreak: "break-word"
              }}
            >
              {ok ? (
                <>
                  <div data-testid="github-check-ok" style={{ color: "#4ade80", fontWeight: 700 }}>
                    GitHub connection works.
                  </div>
                  <div>
                    <span style={{ color: "#71717a" }}>Repo: </span>
                    <span style={{ color: "#e4e4e7" }}>{result.repo}</span>
                  </div>
                  <div>
                    <span style={{ color: "#71717a" }}>Branches: </span>
                    <span style={{ color: "#e4e4e7" }}>{result.branchCount}</span>
                  </div>
                  <div>
                    <span style={{ color: "#71717a" }}>Default branch: </span>
                    <span style={{ color: "#e4e4e7" }}>{result.defaultBranch}</span>
                  </div>
                  {result.configuredBranch && (
                    <div>
                      <span style={{ color: "#71717a" }}>Configured branch: </span>
                      <span style={{ color: "#e4e4e7" }}>{result.configuredBranch}</span>
                    </div>
                  )}
                </>
              ) : (
                <div data-testid="github-check-error" style={{ color: "#fca5a5" }}>
                  {errorText}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            borderTop: "1px solid #27272a",
            paddingTop: "16px"
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e4e4e7" }}>
            AI model
          </div>
          <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#a1a1aa", margin: 0 }}>
            Pick a provider and model. The AI key stays on the server and is never sent to
            this page.
          </p>

          {aiLoading ? (
            <div data-testid="ai-models-loading" style={{ fontSize: "12px", color: "#a1a1aa" }}>
              Loading models...
            </div>
          ) : aiLoadError ? (
            <div data-testid="ai-models-error" style={{ fontSize: "12px", color: "#fca5a5" }}>
              {aiLoadError}
            </div>
          ) : aiChoices ? (
            <>
              {aiChoices.configured === false && (
                <div
                  data-testid="ai-not-configured"
                  style={{ fontSize: "11px", color: "#fde047", lineHeight: "1.5" }}
                >
                  No AI key is set on the server yet. Add VISUALENGINE_AI_API_KEY to use the AI.
                </div>
              )}
              <div
                style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", color: "#a1a1aa" }}
              >
                Provider
                <Select value={selectedProvider} onValueChange={handleProviderChange}>
                  <SelectTrigger
                    data-testid="ai-provider-select"
                    aria-label="AI provider"
                    style={{ width: "100%", height: "34px", fontSize: "12px" }}
                  >
                    <SelectValue placeholder="Choose provider" />
                  </SelectTrigger>
                  <SelectContent>
                    {aiChoices.providers.map((provider) => (
                      <SelectItem
                        key={provider.id}
                        value={provider.id}
                        data-testid={`ai-provider-option-${provider.id}`}
                      >
                        {provider.label || provider.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div
                style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", color: "#a1a1aa" }}
              >
                Model
                <Select value={selectedModel} onValueChange={handleModelChange}>
                  <SelectTrigger
                    data-testid="ai-model-select"
                    aria-label="AI model"
                    style={{ width: "100%", height: "34px", fontSize: "12px" }}
                  >
                    <SelectValue placeholder="Choose model" />
                  </SelectTrigger>
                  <SelectContent>
                    {currentModels.map((model) => (
                      <SelectItem
                        key={model}
                        value={model}
                        data-testid={`ai-model-option-${model}`}
                      >
                        {model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div
                data-testid="ai-model-current"
                style={{ fontSize: "11px", color: "#a1a1aa", fontFamily: "monospace" }}
              >
                Selected: {selectedProvider} · {selectedModel}
                <span data-testid="ai-model-saved" style={{ color: "#4ade80", marginLeft: "6px" }}>
                  saved in this browser
                </span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return ReactDOM.createPortal(modal, document.body);
  }
  return modal;
}
