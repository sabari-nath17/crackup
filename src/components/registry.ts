// Component registry: metadata for curated components rendered in the sandbox.
// The actual rendering happens in public/sandbox/runtime.html.

import type { ComponentCategory } from '../intent.ts'

export interface RegistryComponent {
  id: string
  category: ComponentCategory
  name: string
  description: string
  defaultProps: Record<string, unknown>
  propSchema: PropSpec[]
  tags: string[]
}

export interface PropSpec {
  key: string
  label: string
  type: 'string' | 'number' | 'boolean' | 'select' | 'json'
  default: unknown
  options?: string[]
  min?: number
  max?: number
}

// Curated component registry (metadata only; rendering in sandbox)
export const registry: RegistryComponent[] = [
  // Navigation
  {
    id: 'nav-tabs-01',
    category: 'navigation',
    name: 'Horizontal Tabs',
    description: 'Tabbed navigation with active state',
    defaultProps: { tabs: ['Tab 1', 'Tab 2', 'Tab 3'], active: 0 },
    propSchema: [
      { key: 'tabs', label: 'Tab Labels', type: 'json', default: ['Tab 1', 'Tab 2', 'Tab 3'] },
      { key: 'active', label: 'Active Index', type: 'number', default: 0, min: 0 },
    ],
    tags: ['tabs', 'navigation', 'horizontal'],
  },
  {
    id: 'nav-sidebar-01',
    category: 'navigation',
    name: 'Sidebar Menu',
    description: 'Vertical sidebar navigation',
    defaultProps: { items: ['Dashboard', 'Projects', 'Team', 'Settings'], active: 0 },
    propSchema: [
      { key: 'items', label: 'Menu Items', type: 'json', default: ['Dashboard', 'Projects', 'Team', 'Settings'] },
      { key: 'active', label: 'Active Index', type: 'number', default: 0, min: 0 },
    ],
    tags: ['sidebar', 'navigation', 'vertical'],
  },

  // Inputs
  {
    id: 'input-text-01',
    category: 'inputs',
    name: 'Text Input',
    description: 'Single-line text field with label',
    defaultProps: { label: 'Label', placeholder: 'Enter text...' },
    propSchema: [
      { key: 'label', label: 'Label', type: 'string', default: 'Label' },
      { key: 'placeholder', label: 'Placeholder', type: 'string', default: 'Enter text...' },
    ],
    tags: ['input', 'text', 'form'],
  },
  {
    id: 'input-select-01',
    category: 'inputs',
    name: 'Select Dropdown',
    description: 'Dropdown select with options',
    defaultProps: { label: 'Select option', options: ['Option 1', 'Option 2', 'Option 3'] },
    propSchema: [
      { key: 'label', label: 'Label', type: 'string', default: 'Select option' },
      { key: 'options', label: 'Options', type: 'json', default: ['Option 1', 'Option 2', 'Option 3'] },
    ],
    tags: ['select', 'dropdown', 'form'],
  },

  // Display
  {
    id: 'display-card-01',
    category: 'display',
    name: 'Content Card',
    description: 'Card with title and description',
    defaultProps: { title: 'Card Title', description: 'Card description goes here' },
    propSchema: [
      { key: 'title', label: 'Title', type: 'string', default: 'Card Title' },
      { key: 'description', label: 'Description', type: 'string', default: 'Card description goes here' },
    ],
    tags: ['card', 'content', 'display'],
  },
  {
    id: 'display-badge-01',
    category: 'display',
    name: 'Status Badge',
    description: 'Colored badge for status display',
    defaultProps: { text: 'Active', variant: 'success' },
    propSchema: [
      { key: 'text', label: 'Text', type: 'string', default: 'Active' },
      { key: 'variant', label: 'Variant', type: 'select', default: 'success', options: ['success', 'warning', 'error', 'info'] },
    ],
    tags: ['badge', 'status', 'label'],
  },

  // Feedback
  {
    id: 'feedback-toast-01',
    category: 'feedback',
    name: 'Toast Notification',
    description: 'Temporary notification message',
    defaultProps: { message: 'Operation successful', type: 'success' },
    propSchema: [
      { key: 'message', label: 'Message', type: 'string', default: 'Operation successful' },
      { key: 'type', label: 'Type', type: 'select', default: 'success', options: ['success', 'error', 'info', 'warning'] },
    ],
    tags: ['toast', 'notification', 'feedback'],
  },
  {
    id: 'feedback-progress-01',
    category: 'feedback',
    name: 'Progress Bar',
    description: 'Linear progress indicator',
    defaultProps: { progress: 60, label: 'Loading...' },
    propSchema: [
      { key: 'progress', label: 'Progress (%)', type: 'number', default: 60, min: 0, max: 100 },
      { key: 'label', label: 'Label', type: 'string', default: 'Loading...' },
    ],
    tags: ['progress', 'loading', 'feedback'],
  },

  // Overlays
  {
    id: 'overlay-modal-01',
    category: 'overlays',
    name: 'Modal Dialog',
    description: 'Centered modal with backdrop',
    defaultProps: { title: 'Modal Title', content: 'Modal content goes here' },
    propSchema: [
      { key: 'title', label: 'Title', type: 'string', default: 'Modal Title' },
      { key: 'content', label: 'Content', type: 'string', default: 'Modal content goes here' },
    ],
    tags: ['modal', 'dialog', 'overlay'],
  },
  {
    id: 'overlay-popover-01',
    category: 'overlays',
    name: 'Popover',
    description: 'Floating content popover',
    defaultProps: { content: 'Popover content' },
    propSchema: [
      { key: 'content', label: 'Content', type: 'string', default: 'Popover content' },
    ],
    tags: ['popover', 'tooltip', 'overlay'],
  },

  // Motion
  {
    id: 'motion-slideIn-01',
    category: 'motion',
    name: 'Slide In Panel',
    description: 'Panel that slides in from the side',
    defaultProps: { title: 'Slide Panel', content: 'Panel content' },
    propSchema: [
      { key: 'title', label: 'Title', type: 'string', default: 'Slide Panel' },
      { key: 'content', label: 'Content', type: 'string', default: 'Panel content' },
    ],
    tags: ['slide', 'panel', 'animation'],
  },
  {
    id: 'motion-morph-01',
    category: 'motion',
    name: 'Morphing Button',
    description: 'Button that morphs through states',
    defaultProps: { text: 'Click me' },
    propSchema: [
      { key: 'text', label: 'Button Text', type: 'string', default: 'Click me' },
    ],
    tags: ['button', 'morph', 'animation'],
  },

  // Commerce
  {
    id: 'commerce-pricing-01',
    category: 'commerce',
    name: 'Pricing Card',
    description: 'Pricing plan card with features',
    defaultProps: { plan: 'Pro', price: '$29', features: ['Feature 1', 'Feature 2', 'Feature 3'] },
    propSchema: [
      { key: 'plan', label: 'Plan Name', type: 'string', default: 'Pro' },
      { key: 'price', label: 'Price', type: 'string', default: '$29' },
      { key: 'features', label: 'Features', type: 'json', default: ['Feature 1', 'Feature 2', 'Feature 3'] },
    ],
    tags: ['pricing', 'plan', 'commerce'],
  },
  {
    id: 'commerce-product-01',
    category: 'commerce',
    name: 'Product Card',
    description: 'Product display card',
    defaultProps: { name: 'Product Name', price: '$49.99', image: '' },
    propSchema: [
      { key: 'name', label: 'Product Name', type: 'string', default: 'Product Name' },
      { key: 'price', label: 'Price', type: 'string', default: '$49.99' },
      { key: 'image', label: 'Image URL', type: 'string', default: '' },
    ],
    tags: ['product', 'card', 'commerce'],
  },

  // Layout
  {
    id: 'layout-split-01',
    category: 'layout',
    name: 'Split View',
    description: 'Two-pane split layout',
    defaultProps: { leftContent: 'Left pane', rightContent: 'Right pane', split: 50 },
    propSchema: [
      { key: 'leftContent', label: 'Left Content', type: 'string', default: 'Left pane' },
      { key: 'rightContent', label: 'Right Content', type: 'string', default: 'Right pane' },
      { key: 'split', label: 'Split (%)', type: 'number', default: 50, min: 0, max: 100 },
    ],
    tags: ['split', 'layout', 'panes'],
  },
  {
    id: 'layout-grid-01',
    category: 'layout',
    name: 'Responsive Grid',
    description: 'Grid layout with configurable columns',
    defaultProps: { items: ['Item 1', 'Item 2', 'Item 3', 'Item 4'], columns: 2 },
    propSchema: [
      { key: 'items', label: 'Grid Items', type: 'json', default: ['Item 1', 'Item 2', 'Item 3', 'Item 4'] },
      { key: 'columns', label: 'Columns', type: 'number', default: 2, min: 1, max: 6 },
    ],
    tags: ['grid', 'layout', 'responsive'],
  },
]

export function getComponent(id: string): RegistryComponent | undefined {
  return registry.find((c) => c.id === id)
}

export function getComponentsByCategory(category: ComponentCategory): RegistryComponent[] {
  return registry.filter((c) => c.category === category)
}

export function searchComponents(query: string): RegistryComponent[] {
  const q = query.toLowerCase()
  return registry.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.tags.some((t) => t.includes(q))
  )
}
