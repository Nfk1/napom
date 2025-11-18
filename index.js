const TelegramBot = require('node-telegram-bot-api');
const { format, parse, addDays, addMonths } = require('date-fns');

// Ваш токен от @BotFather
const token = '8593384587:AAHwjluFRnMRdSthfDXjEwgPKy3X-qvXepM';
const bot = new TelegramBot(token, { polling: true });

// Хранилище напоминаний
const reminders = new Map();

// Команды бота
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, 'Привет! Я бот для напоминаний.\n\n' +
    'Доступные команды:\n' +
    '/add — добавить напоминание\n' +
    '/list — список напоминаний\n' +
    '/delete — удалить напоминание');
});

// Добавление напоминания
bot.onText(/\/add/, (msg) => {
  const chatId = msg.chat.id;

  bot.sendMessage(chatId, 'Введите напоминание в формате:\n' +
    '<название> | <день>.<месяц>.<год> <часы>:<минуты> | <тип>\n\n' +
    'Тип: "однократно", "ежедневно" или "ежемесячно"\n\n' +
    'Пример:\n' +
    'Принять таблетки | 20.11.2025 08:00 | ежедневно')
    .then(() => {
      // Ожидаем ответное сообщение
      bot.once('message', (reply) => {
        if (reply.chat.id !== chatId) return;

        const text = reply.text.trim();
        const parts = text.split(' | ');

        if (parts.length !== 3) {
          bot.sendMessage(chatId, 'Неверный формат! Попробуйте снова.');
          return;
        }

        const [title, datetimeStr, type] = parts;
        const validTypes = ['однократно', 'ежедневно', 'ежемесячно'];

        if (!validTypes.includes(type)) {
          bot.sendMessage(chatId, `Тип должен быть: ${validTypes.join(', ')}`);
          return;
        }

        // Парсим дату
        let date;
        try {
          date = parse(datetimeStr, 'dd.MM.yyyy HH:mm', new Date());
          if (isNaN(date.getTime())) {
            bot.sendMessage(chatId, 'Неверная дата!');
            return;
          }
        } catch (e) {
          console.error('Ошибка парсинга даты:', e);
          bot.sendMessage(chatId, 'Ошибка при разборе даты!');
          return;
        }

        // Генерируем уникальный ID
        const reminderId = `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

        reminders.set(reminderId, {
          id: reminderId,
          chatId,
          title,
          date,
          type,
          active: true
        });

        bot.sendMessage(chatId, `Напоминание "${title}" добавлено!\n` +
          `Дата: ${format(date, 'dd.MM.yyyy HH:mm')}\n` +
          `Тип: ${type}`);

        scheduleReminder(reminderId);
      });
    });
});

// Список напоминаний
bot.onText(/\/list/, (msg) => {
  const chatId = msg.chat.id;
  const userReminders = Array.from(reminders.values())
    .filter(r => r.chatId === chatId && r.active);

  if (userReminders.length === 0) {
    bot.sendMessage(chatId, 'У вас нет активных напоминаний.');
    return;
  }

  let listText = 'Ваши напоминания:\n\n';
  userReminders.forEach(r => {
    listText += `• ${r.title}\n` +
      `  Дата: ${format(r.date, 'dd.MM.yyyy HH:mm')}\n` +
      `  Тип: ${r.type}\n` +
      `  ID: ${r.id}\n\n`;
  });

  bot.sendMessage(chatId, listText);
});

// Удаление напоминания
bot.onText(/\/delete/, (msg) => {
  const chatId = msg.chat.id;

  bot.sendMessage(chatId, 'Введите ID напоминания для удаления:')
    .then(() => {
      bot.once('message', (reply) => {
        if (reply.chat.id !== chatId) return;

        const id = reply.text.trim();
        const reminder = reminders.get(id);

        if (!reminder || reminder.chatId !== chatId) {
          bot.sendMessage(chatId, 'Напоминание не найдено!');
          return;
        }

        reminders.delete(id);
        bot.sendMessage(chatId, 'Напоминание удалено!');
      });
    });
});

// Функция планирования напоминания
function scheduleReminder(reminderId) {
  const reminder = reminders.get(reminderId);
  if (!reminder || !reminder.active) return;

  const { chatId, title, date, type } = reminder;

  const delay = date.getTime() - Date.now();

  if (delay <= 0) {
    return; // Время уже прошло
  }

  setTimeout(() => {
    sendReminder(reminderId);

    if (type === 'ежедневно') {
      reminder.date = addDays(reminder.date, 1);
      scheduleReminder(reminderId);
    } else if (type === 'ежемесячно') {
      reminder.date = addMonths(reminder.date, 1);
      scheduleReminder(reminderId);
    }
  }, delay);
}

// Отправка напоминания
function sendReminder(reminderId) {
  const reminder = reminders.get(reminderId);
  if (!reminder || !reminder.active) return;

  const { chatId, title } = reminder;

  const options = {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Сделал ✅', callback_data: `done_${reminderId}` }],
        [{ text: 'Не сделал ❎', callback_data: `retry_${reminderId}` }]
      ]
    }
  };

  bot.sendMessage(chatId, `⏰ Напоминание: ${title}`, options);
}

// Обработка кнопок
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;

  if (data.startsWith('done_')) {
    const reminderId = data.split('_')[1];
    bot.answerCallbackQuery(query.id, 'Напоминание выполнено!');
    bot.editMessageText(
      '✅ Напоминание выполнено!',
      {
        chat_id: chatId,
        message_id: query.message.message_id
      }
    );
  }

  if (data.startsWith('retry_')) {
    const reminderId = data.split('_')[1];
    bot.answerCallbackQuery(query.id, 'Повтор через 10 секунд...');

    setTimeout(() => {
      sendReminder(reminderId);
    }, 60000);
  }
});
