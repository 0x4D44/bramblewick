import './style.css';
import { mountStage1Game } from './gameplay/stage1Controller';

const app = document.getElementById('app');
if (app) {
  mountStage1Game(app);
}
