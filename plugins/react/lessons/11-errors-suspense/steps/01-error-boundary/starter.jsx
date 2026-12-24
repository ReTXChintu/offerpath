import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { error: null };

  render() {
    return this.props.children;
  }
}
