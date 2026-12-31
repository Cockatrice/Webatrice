import plugin from 'tailwindcss/plugin';

const ABSOLUTE_LENGTH = /^-?\d*\.?\d+(px|rem)$/;

/**
 * Applies the app's `--fs-scale` to arbitrary sizes such as `text-[12px]`, after Tailwind's own
 * declaration. Sizes in em or % already follow their parent. The named sizes are scaled in theme.css.
 */
export default plugin(({ matchUtilities }) => {
  matchUtilities(
    { text: (size: string) => (ABSOLUTE_LENGTH.test(size) ? { 'font-size': `calc(${size} * var(--fs-scale, 1))` } : {}) },
    { type: ['absolute-size', 'relative-size', 'length', 'percentage'] },
  );
});
