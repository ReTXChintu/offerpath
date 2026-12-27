import { cx } from '../cx';
import { useTheme, type TextSize, type ThemePreference } from '../theme';
import { IconButton } from './Button';
import { SegmentedControl } from './Form';
import { Menu, MenuLabel, MenuRadioGroup } from './Overlay';

const OPTIONS = [
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'system', label: 'Match the system', icon: 'monitor' },
] as const;

/** A top-bar button that picks the theme: dark, light or the system's. */
export function ThemeToggle() {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <Menu
      label="Theme"
      trigger={
        <IconButton
          icon={resolved === 'dark' ? 'moon' : 'sun'}
          label={`Theme: ${preference === 'system' ? `system (${resolved})` : preference}`}
        />
      }
    >
      <MenuLabel>Theme</MenuLabel>
      <MenuRadioGroup<ThemePreference>
        value={preference}
        onChange={setPreference}
        options={OPTIONS}
      />
    </Menu>
  );
}

/** The same choice as a segmented control. */
export function ThemeSelect() {
  const { preference, setPreference } = useTheme();
  return (
    <SegmentedControl<ThemePreference>
      label="Theme"
      value={preference}
      onChange={setPreference}
      options={OPTIONS}
    />
  );
}

/** Normal or large text. */
export function TextSizeSelect() {
  const { textSize, setTextSize } = useTheme();
  return (
    <SegmentedControl<TextSize>
      label="Text size"
      value={textSize}
      onChange={setTextSize}
      options={[
        { value: 'normal', label: 'Normal text' },
        { value: 'large', label: 'Large text' },
      ]}
    />
  );
}

/**
 * Settings → Appearance, as the canvas draws it: theme cards (Dark, Light,
 * Match the system, each with a swatch) and the text size.
 */
export function AppearanceSettings({ systemLabel = 'Match the system' }: { systemLabel?: string }) {
  const { preference, setPreference, textSize, setTextSize } = useTheme();
  const themes: { value: ThemePreference; label: string; swatch?: 'dark' | 'light' }[] = [
    { value: 'dark', label: 'Dark', swatch: 'dark' },
    { value: 'light', label: 'Light', swatch: 'light' },
    { value: 'system', label: systemLabel },
  ];
  return (
    <div className="appearance-settings">
      <div role="radiogroup" aria-label="Theme" className="choice-cards">
        {themes.map((t) => (
          <label key={t.value} className={cx('choice-card', preference === t.value && 'is-on')}>
            <input
              type="radio"
              name="op-theme"
              value={t.value}
              checked={preference === t.value}
              onChange={() => setPreference(t.value)}
            />
            {t.swatch ? (
              <span className={`theme-swatch theme-swatch-${t.swatch}`} aria-hidden />
            ) : null}
            {t.label}
          </label>
        ))}
      </div>
      <div role="radiogroup" aria-label="Text size" className="choice-cards">
        {(['normal', 'large'] as const).map((size) => (
          <label
            key={size}
            className={cx(
              'choice-card',
              textSize === size && 'is-on',
              size === 'large' && 'is-large',
            )}
          >
            <input
              type="radio"
              name="op-text-size"
              value={size}
              checked={textSize === size}
              onChange={() => setTextSize(size)}
            />
            {size === 'normal' ? 'Normal text' : 'Large text'}
          </label>
        ))}
      </div>
    </div>
  );
}
