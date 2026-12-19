'use client';
import { Component } from 'react';

// Round 32: one broken question or game must never stop the lesson from opening. If an activity fails to draw,
// it is skipped (or, inside the video, the student can carry on watching).
export default class SafeFun extends Component {
  constructor(props) { super(props); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { /* nothing to report to the student */ }
  render() {
    if (this.state.bad) return this.props.fallback ?? null;
    return this.props.children;
  }
}
