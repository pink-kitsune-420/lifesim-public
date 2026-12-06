import { mount } from 'svelte';
import App from './App.svelte';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource-variable/literata/opsz.css';
import '@fontsource-variable/literata/opsz-italic.css';
import './app.css';
import { applyDisplay, loadDisplay } from './lib/display';

// Text size, contrast and motion before the first paint (T-1802).
applyDisplay(loadDisplay());

export default mount(App, { target: document.getElementById('app')! });
