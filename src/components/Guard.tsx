// If something cannot be drawn, say so and offer to undo, instead of leaving an empty window.
import { Component, type ReactNode } from 'react';

interface Props { /** when this changes (after an undo, or another experiment), try to draw again */ of: unknown; onUndo?: () => void; onSave?: () => void; children: ReactNode }

export default class Guard extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: Props) { if (this.state.error && prev.of !== this.props.of) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="guard">
        <h3>This could not be drawn</h3>
        <p>Your data are safe. The last change probably caused it: undo it to go on.</p>
        <div className="row-btns">
          {this.props.onUndo && <button className="primary" onClick={this.props.onUndo}>Undo the last change</button>}
          <button onClick={() => this.setState({ error: null })}>Try again</button>
          {this.props.onSave && <button onClick={this.props.onSave}>Save a copy…</button>}
        </div>
        <p className="muted small">What went wrong: {this.state.error.message}</p>
      </div>
    );
  }
}
