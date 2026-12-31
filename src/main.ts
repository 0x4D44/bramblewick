import './style.css';
import { mountBramblewickGame } from './gameplay/stage1Controller';

const app = document.getElementById('app');
if (app) {
  mountBramblewickGame(app);
}
