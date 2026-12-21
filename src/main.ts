import './style.css';

const root = document.getElementById('app');

if (root) {
  const shell = document.createElement('main');
  shell.className = 'boot-shell';

  const heading = document.createElement('h1');
  heading.textContent = 'MATHINIK v2';

  const subtitle = document.createElement('p');
  subtitle.textContent = 'Foundation initialized.';

  shell.append(heading, subtitle);
  root.replaceChildren(shell);
}
