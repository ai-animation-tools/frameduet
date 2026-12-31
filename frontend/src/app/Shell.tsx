// Каркас окна: шапка с навигацией, уведомление о прошлом сбое, страница
// и всплывающее уведомление об ошибке.
import {
  Alert,
  AppBar,
  Box,
  Button,
  Container,
  Menu,
  MenuItem,
  Snackbar,
  Tab,
  Tabs,
  Toolbar,
  Typography,
} from "@mui/material";
import { useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useProjectCommands } from "../components/ProjectCommands";
import type { Command, WorkspaceMenus } from "../../editor/src";
import { errorText, useI18n } from "../i18n";
import { useApp } from "../store/context";

const tabs = [
  { path: "/", key: "nav.workspace" },
  { path: "/settings", key: "nav.settings" },
] as const;

/** Сообщение о прошлом сеансе, завершившемся не штатно; закрывается до перезапуска. */
function PreviousCrash() {
  const { t, formatDate } = useI18n();
  const crash = useApp((s) => s.previousCrash);
  const [hidden, setHidden] = useState(false);
  if (!crash || hidden) return null;
  return (
    <Alert severity="warning" onClose={() => setHidden(true)} sx={{ mx: 2, mt: 1 }}>
      {crash.startedAt
        ? t("crash.previous", { at: formatDate(crash.startedAt) })
        : t("crash.previousUnknown")}
    </Alert>
  );
}

/** Ошибка из стора: текст по коду из словаря. */
function ErrorNotice() {
  const { t } = useI18n();
  const notice = useApp((s) => s.notice);
  const dismiss = useApp((s) => s.dismissNotice);
  return (
    <Snackbar key={notice?.id} open={notice !== null} autoHideDuration={8000} onClose={dismiss}>
      <Alert severity="error" variant="filled" onClose={dismiss} sx={{ maxWidth: 560 }}>
        {notice ? errorText(t, notice) : null}
      </Alert>
    </Snackbar>
  );
}

function WorkspaceMenu({ label, commands }: { label: string; commands: readonly Command[] }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef<(() => void) | undefined>(undefined);
  return (
    <>
      <Button
        ref={button}
        size="small"
        color="inherit"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {label}
      </Button>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        slotProps={{
          list: { "aria-label": label },
          transition: {
            onExited: () => {
              const run = pending.current;
              pending.current = undefined;
              if (run) {
                button.current?.focus();
                run();
              }
            },
          },
        }}
      >
        {commands.map(({ label, run, disabled, reason, shortcut, pressed }) => (
          <MenuItem
            key={label}
            disabled={disabled || !!reason}
            role={pressed === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-label={label}
            aria-checked={pressed}
            aria-description={reason}
            onClick={() => {
              // Диалог команды получает фокус после закрытия меню.
              pending.current = run;
              setAnchor(null);
            }}
            sx={{ gap: 2, justifyContent: "space-between" }}
          >
            {label}
            {shortcut && (
              <Typography component="kbd" color="text.secondary" variant="caption">
                {shortcut}
              </Typography>
            )}
            {pressed && <span aria-hidden="true">{"✓"}</span>}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

/** Меню окна использует операции проекта и команды открытого редактора. */
export function WorkspaceShellMenus({ menus, active }: { menus: WorkspaceMenus; active: boolean }) {
  const { t } = useI18n();
  const project = useProjectCommands(active);
  const navigate = useNavigate();
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1,
        alignItems: "center",
        px: 1.5,
        py: 0.25,
        minHeight: 34,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Box component="nav" aria-label={t("nav.label")} sx={{ display: "flex" }}>
        <WorkspaceMenu label={t("menu.file")} commands={[...project.commands, ...menus.files]} />
        <WorkspaceMenu label={t("menu.edit")} commands={menus.edit} />
        <WorkspaceMenu
          label={t("menu.view")}
          commands={[...menus.view, { label: t("nav.settings"), run: () => navigate("/settings") }]}
        />
        <WorkspaceMenu label={t("menu.help")} commands={menus.help} />
      </Box>
      <Box
        sx={{
          flex: "1 1 190px",
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "end",
          gap: 1,
        }}
        aria-live="polite"
      >
        <Typography noWrap variant="body2" title={project.path || undefined}>
          {project.title}
        </Typography>
        {project.status && (
          <Typography noWrap variant="caption" color="text.secondary">
            {project.status}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

/** Каркас окна вокруг страницы children. */
export function Shell({ children, workspace }: { children?: ReactNode; workspace: ReactNode }) {
  const { t } = useI18n();
  const name = useApp((s) => s.info?.name ?? "");
  const { pathname } = useLocation();
  const current = tabs.some((tab) => tab.path === pathname) ? pathname : false;
  const inWorkspace = pathname === "/";

  return (
    <Box
      sx={{
        height: "100dvh",
        bgcolor: "background.default",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {!inWorkspace && (
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{ borderBottom: 1, borderColor: "divider" }}
        >
          <Toolbar sx={{ gap: 3 }}>
            <Typography variant="h6" component="div" noWrap>
              {name}
            </Typography>
            <Tabs value={current} component="nav" aria-label={t("nav.label")}>
              {tabs.map((tab) => (
                <Tab key={tab.path} value={tab.path} label={t(tab.key)} component={Link} to={tab.path} />
              ))}
            </Tabs>
          </Toolbar>
        </AppBar>
      )}
      <PreviousCrash />
      {/* При переходе в настройки рабочее пространство остаётся смонтированным. */}
      <Box component="main" hidden={!inWorkspace} sx={{ flex: 1, minHeight: 0 }}>
        {workspace}
      </Box>
      {!inWorkspace && (
        <Box component="main" sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <Container maxWidth="md" sx={{ py: 3 }}>
            {children}
          </Container>
        </Box>
      )}
      <ErrorNotice />
    </Box>
  );
}
