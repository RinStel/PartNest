use super::CommandError;
use crate::{
    bom::cache::InteractiveBomRuntime,
    db::{welding_repository, Database},
};
use std::sync::Mutex;
use tauri::State;

pub use welding_repository::{ConfirmTakeInput, LossResult, TakeResult, WeldingProgress};

pub fn confirm_take_service(
    db: &Database,
    input: ConfirmTakeInput,
) -> Result<TakeResult, CommandError> {
    welding_repository::confirm_take(db, input)
}

pub fn confirm_take_authorized_service(
    db: &Database,
    runtime: &InteractiveBomRuntime,
    mut input: ConfirmTakeInput,
) -> Result<TakeResult, CommandError> {
    let bom_quantity = runtime
        .validate_welding_selection(
            db,
            &input.session_id,
            &input.component_key,
            &input.side,
            &input.designators,
        )
        .map_err(|error| CommandError::Validation(error.user_message()))?;
    input.bom_quantity = bom_quantity;
    confirm_take_service(db, input)
}

pub fn record_welding_loss_authorized_service(
    db: &Database,
    runtime: &InteractiveBomRuntime,
    mut input: ConfirmTakeInput,
) -> Result<LossResult, CommandError> {
    input.bom_quantity = runtime
        .validate_welding_selection(
            db,
            &input.session_id,
            &input.component_key,
            &input.side,
            &input.designators,
        )
        .map_err(|error| CommandError::Validation(error.user_message()))?;
    welding_repository::record_welding_loss(db, input)
}

pub fn reverse_take_service(db: &Database, movement_id: &str) -> Result<TakeResult, CommandError> {
    welding_repository::reverse_take(db, movement_id)
}

pub fn get_welding_progress_service(
    db: &Database,
    session_id: &str,
) -> Result<Vec<WeldingProgress>, CommandError> {
    welding_repository::get_welding_progress(db, session_id)
}

/// Leave the current welding session. Already taken parts stay deducted; only
/// new takes are stopped.
pub fn end_welding_session_service(db: &Database, session_id: &str) -> Result<(), CommandError> {
    welding_repository::end_welding_session(db, session_id)
}

#[tauri::command(rename = "end_welding_session")]
pub fn end_welding_session(
    session_id: String,
    database: State<'_, Mutex<Database>>,
    runtime: State<'_, Mutex<InteractiveBomRuntime>>,
) -> Result<(), CommandError> {
    let database = database.lock().map_err(super::lock_error)?;
    let runtime = runtime.lock().map_err(super::lock_error)?;
    end_welding_session_service(&database, &session_id)?;
    // Invalidate under the same database/runtime lock order as opening a session.
    // A concurrent open must not have its newly published token revoked.
    runtime
        .invalidate_active_session()
        .map_err(|error| CommandError::Database(error.to_string()))
}

#[tauri::command(rename = "confirm_take")]
pub fn confirm_take(
    input: ConfirmTakeInput,
    database: State<'_, Mutex<Database>>,
    runtime: State<'_, Mutex<InteractiveBomRuntime>>,
) -> Result<TakeResult, CommandError> {
    let database = database.lock().map_err(super::lock_error)?;
    let runtime = runtime.lock().map_err(super::lock_error)?;
    confirm_take_authorized_service(&database, &runtime, input)
}

#[tauri::command(rename = "record_welding_loss")]
pub fn record_welding_loss(
    input: ConfirmTakeInput,
    database: State<'_, Mutex<Database>>,
    runtime: State<'_, Mutex<InteractiveBomRuntime>>,
) -> Result<LossResult, CommandError> {
    let database = database.lock().map_err(super::lock_error)?;
    let runtime = runtime.lock().map_err(super::lock_error)?;
    record_welding_loss_authorized_service(&database, &runtime, input)
}

#[tauri::command(rename = "reverse_take")]
pub fn reverse_take(
    movement_id: String,
    database: State<'_, Mutex<Database>>,
) -> Result<TakeResult, CommandError> {
    let database = database.lock().map_err(super::lock_error)?;
    reverse_take_service(&database, &movement_id)
}

#[tauri::command(rename = "get_welding_progress")]
pub fn get_welding_progress(
    session_id: String,
    database: State<'_, Mutex<Database>>,
) -> Result<Vec<WeldingProgress>, CommandError> {
    let database = database.lock().map_err(super::lock_error)?;
    get_welding_progress_service(&database, &session_id)
}
