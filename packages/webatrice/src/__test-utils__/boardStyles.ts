import postcss from 'postcss';
import appStyles from '../index.css?inline';

function motionStyles(): string {
  const root = postcss.parse(appStyles);
  root.walkDecls((decl) => {
    if (!/^(animation|transition|transform|translate|rotate|scale|--tw-(scale|translate|rotate|skew))/.test(decl.prop)) {
      decl.remove();
    }
  });
  return root.toString().replace(/(?<!\\):hover/g, '[data-test-hover]');
}

const css = motionStyles();

export function mountBoardStyles(): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  return style;
}
