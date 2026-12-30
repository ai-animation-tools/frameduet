import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useMemo } from "react";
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

/** Команды и фактическое состояние открытого проекта. */
export function ProjectCommands({ active }: { active: boolean }) {
  const { t } = useI18n();
  const labels = useProjectLabels();
  const path = useApp((s) => s.projectPath);
  const dirty = useApp((s) => s.projectDirty);
  const draft = useApp((s) => s.draftStatus);
  const busy = useApp((s) => s.projectBusy);
  const available = useApp((s) => s.ready && !s.importing && !s.recoveryAvailable && !s.projectPrompt);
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
  return (
    <Stack
      direction="row"
      useFlexGap
      sx={{
        flexWrap: "wrap",
        alignItems: "center",
        gap: 1,
        px: 2,
        py: 0.5,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Stack
        direction="row"
        useFlexGap
        sx={{ flexWrap: "wrap" }}
        role="group"
        aria-label={t("project.commands")}
      >
        <Button size="small" disabled={disabled} onClick={() => void request("new", labels)}>
          {t("project.new")}
        </Button>
        <Button size="small" disabled={disabled} onClick={() => void request("open", labels)}>
          {t("project.open")}
        </Button>
        <Button
          size="small"
          disabled={disabled}
          aria-keyshortcuts="Control+S Meta+S"
          onClick={() => void save(false, labels.saveTitle)}
        >
          {t("project.save")}
        </Button>
        <Button
          size="small"
          disabled={disabled}
          aria-keyshortcuts="Control+Shift+S Meta+Shift+S"
          onClick={() => void save(true, labels.saveTitle)}
        >
          {t("project.saveAs")}
        </Button>
      </Stack>
      <Box sx={{ flex: "1 1 190px", minWidth: 0 }} aria-live="polite">
        <Typography noWrap variant="body2" title={path || undefined}>
          {path || t("project.untitled")}
        </Typography>
        {(busy || dirty || draft === "failed") && (
          <Typography variant="caption" color="text.secondary">
            {t(busy ? "project.working" : statusKeys[draft])}
          </Typography>
        )}
      </Box>
    </Stack>
  );
}

/** Общие диалоги проекта остаются доступны из настроек при закрытии окна. */
export function ProjectDialogs() {
  const { t } = useI18n();
  const labels = useProjectLabels();
  const busy = useApp((s) => s.projectBusy || s.importing);
  const closing = useApp((s) => s.closeRequested);
  const recovery = useApp((s) => s.recoveryAvailable);
  const prompt = useApp((s) => s.projectPrompt);
  const request = useApp((s) => s.requestProject);
  const resolve = useApp((s) => s.resolveProject);
  const recover = useApp((s) => s.resolveRecovery);

  useEffect(() => {
    if (closing && !busy) void request("close", labels);
  }, [busy, closing, labels, request]);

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
          <DialogContentText id="project-unsaved-body">{t("project.unsavedBody")}</DialogContentText>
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
