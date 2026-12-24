import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { i18n } from "./i18n";
import { captureJoinLink } from "./lib/join-link";
import { createAppRouter } from "./router";
import "./main.css";

// Before the router reads the address: the fragment holds the pairing secret.
captureJoinLink();

createApp(App).use(createPinia()).use(createAppRouter()).use(i18n).mount("#app");
