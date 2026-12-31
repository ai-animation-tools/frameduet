import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import type { Command } from "../../editor/src";
import { useI18n } from "../i18n";
import { useApp } from "../store/context";

function useProjectLabels() {
  const { t } = useI18n();
  return useMemo(
    () => ({
      openTitle: t("project.open"),
      openFilter: t("project.filter"),
      saveTitle: t("project.pickFolder"),
    }),
    [t],
  );
}

const statusKeys = {
  idle: "project.dirty",
  writing: "project.writing",
  ready: "project.draftReady",
  failed: "project.draftFailed",
} as const;

function useProjectAvailable() {
  return useApp((s) => s.ready && !s.importing && !s.recoveryAvailable && !s.projectPrompt);
}

/** Команда открытия проекта используется в меню и на пустом холсте. */
export function useOpenProjectCommand(): Command {
  const labels = useProjectLabels();
  const available = useProjectAvailable();
  const busy = useApp((s) => s.projectBusy);
  const request = useApp((s) => s.requestProject);
  return { label: labels.openTitle, disabled: !available || busy, run: () => void request("open", labels) };
}

/** Команды и фактическое состояние открытого проекта. */
export function useProjectCommands(active: boolean) {
  const { t } = useI18n();
  const labels = useProjectLabels();
  const path = useApp((s) => s.projectPath);
  const dirty = useApp((s) => s.projectDirty);
  const draft = useApp((s) => s.draftStatus);
  const busy = useApp((s) => s.projectBusy);
  const available = useProjectAvailable();
  const openProject = useOpenProjectCommand();
  const request = useApp((s) => s.requestProject);
  const save = useApp((s) => s.saveProject);

  useEffect(() => {
    if (!active) return;
    function keyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.code !== "KeyS") return;
      event.preventDefault();
      if (available && !busy && !event.repeat) void save(event.shiftKey, labels.saveTitle);
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, [active, available, busy, labels, save]);

  const disabled = !available || busy;
  const commands: Command[] = [
    { label: t("project.new"), disabled, run: () => void request("new", labels) },
    openProject,
    {
      label: t("project.save"),
      disabled,
      run: () => void save(false, labels.saveTitle),
      shortcut: "Ctrl/⌘+S",
    },
    {
      label: t("project.saveAs"),
      disabled,
      run: () => void save(true, labels.saveTitle),
      shortcut: "Ctrl/⌘+Shift+S",
    },
  ];
  const parts = path.split(/[\\/]/);
  const filename = parts.at(-1);
  return {
    commands,
    path,
    title: (filename === "project.frameduet" ? parts.at(-2) : filename) || t("project.untitled"),
    status: busy || dirty || draft === "failed" ? t(busy ? "project.working" : statusKeys[draft]) : "",
  };
}

/** Общие диалоги проекта остаются доступны из настроек при закрытии окна. */
export function ProjectDialogs() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const labels = useProjectLabels();
  const busy = useApp((s) => s.projectBusy || s.importing);
  const closing = useApp((s) => s.closeRequested);
  const recovery = useApp((s) => s.recoveryAvailable);
  const prompt = useApp((s) => s.projectPrompt);
  const externalOpenCount = useApp((s) => s.externalOpenCount);
  const observedExternalOpen = useRef(0);
  const request = useApp((s) => s.requestProject);
  const resolve = useApp((s) => s.resolveProject);
  const recover = useApp((s) => s.resolveRecovery);

  useEffect(() => {
    if (closing && !busy) void request("close", labels);
  }, [busy, closing, labels, request]);

  useEffect(() => {
    if (observedExternalOpen.current === externalOpenCount) return;
    observedExternalOpen.current = externalOpenCount;
    void navigate("/", { replace: true });
  }, [externalOpenCount, navigate]);

  return (
    <>
      <Dialog
        open={prompt !== null}
        onClose={() => void resolve("cancel", labels)}
        aria-labelledby="project-unsaved-title"
        aria-describedby="project-unsaved-body"
      >
        <DialogTitle id="project-unsaved-title">{t("project.unsavedTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText id="project-unsaved-body">
            {t(prompt === "open-request" ? "project.unsavedOpenRequestedBody" : "project.unsavedBody")}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => void resolve("cancel", labels)}>
            {t("project.cancel")}
          </Button>
          <Button color="error" onClick={() => void resolve("discard", labels)}>
            {t("project.discard")}
          </Button>
          <Button variant="contained" onClick={() => void resolve("save", labels)}>
            {t("project.save")}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={recovery}
        aria-labelledby="project-recovery-title"
        aria-describedby="project-recovery-body"
      >
        <DialogTitle id="project-recovery-title">{t("project.recoveryTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText id="project-recovery-body">{t("project.recoveryBody")}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => void recover(false)}>
            {t("project.discardDraft")}
          </Button>
          <Button disabled={busy} autoFocus variant="contained" onClick={() => void recover(true)}>
            {t("project.recover")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
