import { Component } from "react";
import { ErrorState } from "./ui";

export default class CrashBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("[workforce]", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorState title="משהו השתבש במסך הזה" onRetry={() => window.location.assign("/")} />;
  }
}
