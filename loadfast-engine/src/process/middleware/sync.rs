/*
 * LoadFast Sync Middleware
 *
 * Handles sync-related events by dispatching them to external handlers
 */

use super::super::Middleware;
use crate::event::{Event, EventType};

/// Handler trait for sync events
pub trait SyncHandler {
    fn handle_sync_now(&self);
    fn handle_sync_enable(&self);
    fn handle_sync_disable(&self);
}

pub struct SyncMiddleware {
    sync_handler: Box<dyn SyncHandler + Send + Sync>,
}

impl SyncMiddleware {
    pub fn new(sync_handler: Box<dyn SyncHandler + Send + Sync>) -> Self {
        Self { sync_handler }
    }
}

impl Middleware for SyncMiddleware {
    fn name(&self) -> &'static str {
        "sync"
    }

    fn next(&self, event: Event, _: &mut dyn FnMut(Event)) -> Event {
        match &event.etype {
            EventType::SyncRequest => {
                self.sync_handler.handle_sync_now();
                event
            }
            EventType::SyncEnableRequest => {
                self.sync_handler.handle_sync_enable();
                event
            }
            EventType::SyncDisableRequest => {
                self.sync_handler.handle_sync_disable();
                event
            }
            _ => event,
        }
    }
}
