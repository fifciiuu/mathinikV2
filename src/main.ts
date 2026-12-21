import { mountDevLab } from './dev/dev_lab.ts';
import './style.css';

function isDevLabRequested(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('lab') === '1' || window.location.hash === '#devlab';
}

const root = document.getElementById('app');

if (root) {
  if (isDevLabRequested()) {
    mountDevLab(root);
  } else {
    const shell = document.createElement('main');
    shell.className = 'boot-shell';

    const heading = document.createElement('h1');
    heading.textContent = 'MATHINIK v2';

    const subtitle = document.createElement('p');
    subtitle.textContent = 'Foundation initialized.';

    shell.append(heading, subtitle);
    root.replaceChildren(shell);
  }
}
