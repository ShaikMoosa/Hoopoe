//! End-to-end driving of the real app: a test names a control (the same name
//! the app records when it paints it) and this module clicks that spot, types
//! into the focused field, and reads back what changed. Nothing shortcuts the
//! UI: every step goes through egui's own input queue, so a step only passes
//! when the window would have responded to a person doing the same thing.

use eframe::egui::{self, Event, Key, Modifiers, PointerButton, Pos2, RawInput, Rect, Vec2};

use crate::app::Hoopoe;

/// One window of the app, driven from a fixed-size screen.
pub struct Harness {
    ctx: egui::Context,
    pub app: Hoopoe,
    screen: Rect,
    time: f64,
    pub frames: u64,
    /// Held modifiers, so a Ctrl chord reads the same as it does for a person.
    held: Modifiers,
}

impl Harness {
    pub fn new(width: f32, height: f32) -> Self {
        Self::with_store(crate::model::Store::seed(), width, height)
    }

    /// A window over a known workspace, the way reopening the app works.
    pub fn with_store(store: crate::model::Store, width: f32, height: f32) -> Self {
        let ctx = egui::Context::default();
        crate::theme::install(&ctx);
        ctx.set_pixels_per_point(1.0);
        let app = Hoopoe::for_store(store);
        let screen = Rect::from_min_size(Pos2::ZERO, Vec2::new(width, height));
        let mut h = Self {
            ctx,
            app,
            screen,
            time: 0.0,
            frames: 0,
            held: Modifiers::default(),
        };
        // two warm-up frames so the layout settles before anything is clicked
        h.step();
        h.step();
        h
    }

    fn raw(&self, events: Vec<Event>) -> RawInput {
        RawInput {
            screen_rect: Some(self.screen),
            time: Some(self.time),
            predicted_dt: 1.0 / 60.0,
            modifiers: self.held,
            events,
            focused: true,
            ..Default::default()
        }
    }

    /// Runs one frame with the given events.
    pub fn step_events(&mut self, events: Vec<Event>) {
        self.frames += 1;
        self.time += 1.0 / 60.0;
        let raw = self.raw(events);
        let _ = self.ctx.run(raw, |ctx| {
            let mut frame = eframe::Frame::_new_kittest();
            <Hoopoe as eframe::App>::update(&mut self.app, ctx, &mut frame);
        });
    }

    pub fn step(&mut self) {
        self.step_events(Vec::new());
    }

    pub fn steps(&mut self, n: usize) {
        for _ in 0..n {
            self.step();
        }
    }

    /// Where the app last painted the control with this name.
    pub fn rect(&self, name: &str) -> Option<Rect> {
        self.app.hit(name)
    }

    pub fn has(&self, name: &str) -> bool {
        self.app.hit(name).is_some()
    }

    /// The centre of a named control, or a clear panic naming what was missing.
    pub fn at(&self, name: &str) -> Pos2 {
        match self.app.hit(name) {
            Some(r) => r.center(),
            None => panic!(
                "no control called {name:?} was painted; the app drew {:?}",
                self.app.hit_names()
            ),
        }
    }

    /// A full click: move, press, release, then let the app settle.
    pub fn click(&mut self, name: &str) {
        let pos = self.at(name);
        self.click_pos(pos);
    }

    pub fn click_pos(&mut self, pos: Pos2) {
        self.step_events(vec![Event::PointerMoved(pos)]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Primary,
            pressed: true,
            modifiers: Modifiers::default(),
        }]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Primary,
            pressed: false,
            modifiers: Modifiers::default(),
        }]);
        // one more frame so anything the click opened has painted itself
        self.step();
    }

    /// Clicks a control that only exists once it has been drawn.
    pub fn click_after(&mut self, name: &str, frames: usize) {
        self.steps(frames);
        self.click(name);
    }

    /// Moves the pointer off everything, so no hover state carries over.
    pub fn unhover(&mut self) {
        self.step_events(vec![Event::PointerGone]);
    }

    pub fn type_text(&mut self, text: &str) {
        for ch in text.chars() {
            self.step_events(vec![Event::Text(ch.to_string())]);
        }
        self.step();
    }

    pub fn press(&mut self, key: Key) {
        self.press_mod(key, Modifiers::default());
    }

    pub fn press_mod(&mut self, key: Key, modifiers: Modifiers) {
        // egui reads the held modifiers from the frame's input, not only from
        // the key event, so they have to be down while the key is pressed.
        self.held = modifiers;
        self.step_events(vec![Event::Key {
            key,
            physical_key: None,
            pressed: true,
            repeat: false,
            modifiers,
        }]);
        self.step_events(vec![Event::Key {
            key,
            physical_key: None,
            pressed: false,
            repeat: false,
            modifiers,
        }]);
        self.held = Modifiers::default();
        self.step();
    }

    pub fn ctrl(&mut self, key: Key) {
        self.press_mod(key, Modifiers::COMMAND);
    }

    /// Runs frames until the named control is painted, then clicks it.
    pub fn wait_click(&mut self, name: &str) {
        for _ in 0..60 {
            if self.has(name) {
                self.click(name);
                return;
            }
            self.step();
        }
        panic!("{name:?} never appeared");
    }

    /// Runs frames until the named control is gone.
    pub fn wait_gone(&mut self, name: &str) {
        for _ in 0..60 {
            if !self.has(name) {
                return;
            }
            self.step();
        }
        panic!("{name:?} never went away");
    }

    /// Clicks a menu entry by the words a person reads on it.
    pub fn click_menu(&mut self, text: &str) {
        let rect = self
            .app
            .menu_rect(text)
            .unwrap_or_else(|| panic!("no menu entry {text:?} was painted"));
        self.click_pos(rect.center());
    }

    /// Drags one named control onto another: press on the first, move in
    /// steps so the app sees a drag rather than a jump, release over the
    /// second. This is how a person moves a card between board columns.
    pub fn drag_onto(&mut self, from: &str, to: &str) {
        let a = self.at(from);
        let b = self.at(to);
        self.step_events(vec![Event::PointerMoved(a)]);
        self.step_events(vec![Event::PointerButton {
            pos: a,
            button: PointerButton::Primary,
            pressed: true,
            modifiers: Modifiers::default(),
        }]);
        // A few small moves, so the app can tell a drag from a click.
        for i in 1..=6 {
            let t = i as f32 / 6.0;
            let p = Pos2::new(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
            self.step_events(vec![Event::PointerMoved(p)]);
        }
        self.step_events(vec![Event::PointerButton {
            pos: b,
            button: PointerButton::Primary,
            pressed: false,
            modifiers: Modifiers::default(),
        }]);
        self.step();
        self.step();
    }

    /// Right-clicks a named control, opening its context menu.
    pub fn right_click(&mut self, name: &str) {
        let pos = self.at(name);
        self.step_events(vec![Event::PointerMoved(pos)]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Secondary,
            pressed: true,
            modifiers: Modifiers::default(),
        }]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Secondary,
            pressed: false,
            modifiers: Modifiers::default(),
        }]);
        self.step();
        self.step();
    }

    /// Clicks with Ctrl held, the way a person picks a second row.
    pub fn ctrl_click(&mut self, name: &str) {
        let pos = self.at(name);
        self.step_events(vec![Event::PointerMoved(pos)]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Primary,
            pressed: true,
            modifiers: Modifiers::COMMAND,
        }]);
        self.step_events(vec![Event::PointerButton {
            pos,
            button: PointerButton::Primary,
            pressed: false,
            modifiers: Modifiers::COMMAND,
        }]);
        self.step();
        self.step();
    }
}
