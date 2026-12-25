import { Component } from '@angular/core';
import { WorkspaceShellComponent } from './components/workspace-shell/workspace-shell.component';

@Component({
  selector: 'app-root',
  imports: [WorkspaceShellComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {}
