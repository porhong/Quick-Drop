import { createRouter, createWebHistory } from "vue-router";

/** A function, because the history reads the address as soon as it is created. */
export const createAppRouter = () =>
  createRouter({
    history: createWebHistory(),
    scrollBehavior: (to, _from, saved) => saved ?? (to.hash ? { el: to.hash, top: 16 } : { top: 0 }),
    routes: [
      { path: "/", component: () => import("../views/PcView.vue") },
      { path: "/join", component: () => import("../views/JoinView.vue") },
      { path: "/about", component: () => import("../views/AboutView.vue") },
      { path: "/privacy", component: () => import("../views/PrivacyView.vue") },
      { path: "/:path(.*)*", redirect: "/" },
    ],
  });
