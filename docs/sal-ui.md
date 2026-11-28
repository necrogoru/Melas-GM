# Sal UI

## SalModal

Use `v-model:open` to control visibility and `title` to label the dialog.
`size="md"` is the default with a 440px maximum; `size="lg"` increases the
maximum to 608px. `manage-focus` opts into moving focus into the dialog,
trapping Tab navigation, and restoring focus when it closes. It defaults to
false. The optional `footer` slot holds actions. `closable` defaults to true;
when false, the close button, Escape, and backdrop do not dismiss the dialog.
The restart confirmation is an in-app example of the large managed dialog.
