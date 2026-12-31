import {
  Alert,
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useRef, type ReactNode } from "react";
import { HelpDialog } from "../../../editor/src";
import { Language, Theme } from "../../api";
import { AppUpdates } from "../../components/AppUpdates";
import { useI18n, type MessageKey } from "../../i18n";
import { useApp, useAppStore } from "../../store/context";
import { useLang } from "../../store/selectors";

const languages: { value: string; key: MessageKey }[] = [
  { value: Language.System, key: "settings.language.system" },
  { value: Language.RU, key: "settings.language.ru" },
  { value: Language.EN, key: "settings.language.en" },
];

const themes: { value: string; key: MessageKey }[] = [
  { value: Theme.System, key: "settings.theme.system" },
  { value: Theme.Light, key: "settings.theme.light" },
  { value: Theme.Dark, key: "settings.theme.dark" },
];

function Section({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Paper variant="outlined" component="section" sx={{ p: 2.5 }}>
      <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>
        {title}
      </Typography>
      <Stack spacing={1.5}>{children}</Stack>
    </Paper>
  );
}

/** Выбор одного значения из нескольких кнопками; подпись — для чтения с экрана. */
function Choice(props: {
  label: string;
  value: string;
  options: { value: string; key: MessageKey }[];
  onChange: (v: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Stack spacing={0.5}>
      <Typography variant="body2" color="text.secondary" component="div">
        {props.label}
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={props.value}
        aria-label={props.label}
        onChange={(_, v: string | null) => v !== null && props.onChange(v)}
      >
        {props.options.map((o) => (
          <ToggleButton key={o.value} value={o.value}>
            {t(o.key)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}

/**
 * Страница настроек — язык, тема, сведения о сборке, обновления и папка журнала.
 */
export function SettingsPage() {
  const { t } = useI18n();
  const language = useLang();
  const { app: palette } = useTheme();
  const help = useRef<() => void>(null);
  const ready = useApp((s) => s.ready && !s.recoveryAvailable && !s.projectPrompt && !s.projectBusy);
  const settings = useApp((s) => s.settings);
  const broken = useApp((s) => s.settingsBroken);
  const info = useApp((s) => s.info);
  // Действия берутся из стора без подписки: страница перерисовывается только от данных.
  const actions = useAppStore().getState();

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
        <Typography variant="h4" component="h1">
          {t("settings.title")}
        </Typography>
        <Button onClick={() => help.current?.()} disabled={!ready} aria-keyshortcuts="F1">
          {t("menu.help")}
        </Button>
      </Stack>
      <HelpDialog
        action={help}
        active={ready}
        context="settings"
        language={language}
        palette={palette}
        editing
        importing
        templates
        project
        openProject
        sheetOutput
        sliceOutput
        settings
      />
      {broken && <Alert severity="warning">{t("settings.broken")}</Alert>}

      <Section title={t("settings.appearance")}>
        <Choice
          label={t("settings.language")}
          value={settings.ui.language}
          options={languages}
          onChange={(v) => void actions.setLanguage(v)}
        />
        <Choice
          label={t("settings.theme")}
          value={settings.ui.theme}
          options={themes}
          onChange={(v) => void actions.setTheme(v)}
        />
        <FormControlLabel
          control={
            <Switch
              checked={!settings.ui.hideHints}
              onChange={(_, checked) => void actions.setHideHints(!checked)}
            />
          }
          label={t("settings.hints")}
        />
      </Section>

      <Section title={t("updates.title")}>
        <AppUpdates />
      </Section>

      <Section title={t("settings.about")}>
        {info && (
          <Typography variant="body2">
            {t("settings.version", { version: info.version })}
            <br />
            {t("settings.format", { format: info.format || t("settings.format.none") })}
          </Typography>
        )}
        <div>
          <Button variant="outlined" onClick={() => void actions.openLogFolder()}>
            {t("settings.openLogs")}
          </Button>
        </div>
      </Section>
    </Stack>
  );
}
