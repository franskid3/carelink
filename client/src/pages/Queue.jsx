import QueueBoard from '../components/QueueBoard.jsx';

export default function Queue() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Waiting room</h1>
          <p>Today's patients. This board updates live.</p>
        </div>
      </div>
      <QueueBoard />
    </>
  );
}
