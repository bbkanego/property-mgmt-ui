import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatCard } from '@angular/material/card';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

/**
 * Landing page — the public entry point of the app.
 * Marketing-style hero plus a short feature overview, with links into
 * sign-in and the workspace dashboard.
 */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, MatCard, MatButton, MatIcon],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
})
export class LandingComponent {}
