const helpLauncher = document.getElementById('helpLauncher');
const helpPanel = document.getElementById('helpPanel');
const helpTopics = {
  'Sign-in help': 'Open Sign in / Register and choose Forgot password? to get an email reset link.',
  'Identity review': 'Find your review status under Account → Customer ID verification, or under Professional verification if you offer services.',
  'Quotes and bookings': 'Open My requests in your dashboard to see quotes, booking details and messages.',
  'Fraud or safety': 'Open the request or quote and choose Report a problem to send a private Trust & Safety report.'
};
const supportTopics = {account:'Account access',verification:'Identity verification',booking:'Quotes and bookings',other:'Something else'};

function toggleHelp(open, restoreFocus = true) {
  helpPanel.hidden = !open;
  helpLauncher.setAttribute('aria-expanded',String(open));
  if (open) document.getElementById('helpTitle').focus();
  else if (restoreFocus) helpLauncher.focus();
}
function openHelpFromModal() {
  modal.close();
  toggleHelp(true);
}
helpLauncher.onclick = () => toggleHelp(helpPanel.hidden);
document.getElementById('helpClose').onclick = () => toggleHelp(false);
helpPanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') toggleHelp(false);
});
for (const [label,answer] of Object.entries(helpTopics)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = () => {
    const response = document.getElementById('helpAnswer');
    response.hidden = false;
    response.textContent = answer;
  };
  document.getElementById('helpTopics').append(button);
}
document.getElementById('helpContact').onclick = () => {
  toggleHelp(false,false);
  if (session?.access_token) return supportTickets();
  show('<h2>Contact FixAm Support</h2><p>Sign in to open a private conversation. If you forgot your password, request a reset link.</p>'+
    '<button type="button" id="supportSignIn">Sign in</button> <button type="button" id="supportReset">Reset password</button>');
  document.getElementById('supportSignIn').onclick = () => login(supportTickets);
  document.getElementById('supportReset').onclick = () => requestPasswordReset(supportTickets);
};

async function supportTickets(inbox = false) {
  try {
    const user = session.user.id;
    const filter = inbox ? '' : 'user_id=eq.'+user+'&';
    const tickets = await req('/rest/v1/support_tickets?'+filter+'order=created_at.desc&limit=100');
    const back = inbox ? '<button type="button" onclick="ready(board)">Dashboard</button>' :
      '<button type="button" onclick="newSupportTicket()">New conversation</button>';
    show('<h2>'+(inbox?'Support inbox':'My support conversations')+'</h2>'+back+
      (tickets.map(ticket=>'<article class="job"><h3>'+esc(supportTopics[ticket.topic])+'</h3><p>'+
        (ticket.status==='closed'?'Closed':'Open')+'</p><button type="button" data-support-id="'+esc(ticket.id)+'">Open conversation</button></article>').join('') ||
        '<p>No conversations yet.</p>'));
    for (const button of content.querySelectorAll('[data-support-id]')) {
      button.onclick = () => supportThread(button.dataset.supportId,inbox);
    }
  } catch (error) { show('<p role="alert">'+esc(error.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}

function newSupportTicket(jobId) {
  form('<h2>Message FixAm Support</h2>'+
    '<label for="supportTopic">Topic</label><select id="supportTopic" name="topic" required>'+
    Object.entries(supportTopics).map(([key,label])=>'<option value="'+key+'">'+esc(label)+'</option>').join('')+'</select>'+
    (jobId?'<p>This conversation will include your request reference.</p>':'')+
    '<label for="supportDetails">How can we help?</label><textarea id="supportDetails" name="details" maxlength="2000" required></textarea>'+
    '<p>Leave out passwords, payment details and ID numbers.</p><button type="button" id="supportCancel">Back</button>',
    async data=>{
      const [ticket] = await req('/rest/v1/support_tickets','POST',{
        topic:data.topic,details:data.details.trim(),...(jobId?{job_id:jobId}:{})
      });
      await supportThread(ticket.id);
    });
  if (jobId) document.getElementById('supportTopic').value = 'booking';
  document.getElementById('supportCancel').onclick = () => jobId ? taskDetail(jobId) : supportTickets();
}

async function supportThread(id,inbox = false) {
  try {
    const key = encodeURIComponent(id);
    const [tickets,messages] = await Promise.all([
      req('/rest/v1/support_tickets?id=eq.'+key),
      req('/rest/v1/support_messages?ticket_id=eq.'+key+'&order=created_at.desc,id.desc&limit=100')
    ]);
    const [ticket] = tickets;
    if (!ticket) throw Error('Conversation unavailable.');
    const message = (sender,body) => '<article class="support-message"><strong>'+sender+'</strong><p>'+esc(body)+'</p></article>';
    const customer = inbox ? 'Requester' : 'You';
    const heading = '<h2>'+esc(supportTopics[ticket.topic])+'</h2><p role="status">'+(ticket.status==='closed'?'Closed':'Open')+'</p>'+
      '<button type="button" id="supportList">Back to conversations</button> <button type="button" id="supportRefresh">Refresh</button>'+
      (inbox&&ticket.job_id?'<p>Request reference: '+esc(ticket.job_id)+'</p>':'')+
      '<div class="support-thread">'+message(customer,ticket.details)+messages.reverse().map(entry=>
        message(entry.sender_id===ticket.user_id?customer:'FixAm Support',entry.body)).join('')+'</div>';
    if (ticket.status==='open') {
      form(heading+'<label for="supportReply">Reply</label><textarea id="supportReply" name="body" maxlength="2000" required></textarea>',
        async data=>{
          await req('/rest/v1/support_messages','POST',{ticket_id:ticket.id,body:data.body.trim()});
          await supportThread(id,inbox);
        });
      if (inbox) {
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = 'Close conversation';
        close.onclick = async () => {
          close.disabled = true;
          try {
            await req('/rest/v1/support_tickets?id=eq.'+key,'PATCH',{status:'closed'});
            await supportThread(id,inbox);
          } catch (error) {
            const alert = document.getElementById('error');
            if (alert) alert.textContent = error.message;
            close.disabled = false;
          }
        };
        content.append(close);
      }
    } else show(heading);
    document.getElementById('supportList').onclick = () => supportTickets(inbox);
    document.getElementById('supportRefresh').onclick = () => supportThread(id,inbox);
  } catch (error) { show('<p role="alert">'+esc(error.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}
